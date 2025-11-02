import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../constants/Colors';
import { useApi } from '../../hooks/useApi';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

interface FieldValue {
  field_id: string;
  value: any;
  is_draft: boolean;
  generates_task?: boolean;
  task_duration?: number;
  task_frequency?: number;
  task_name?: string;
}

export default function WeeklyReviewScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { request } = useApi();

  const [weekly, setWeekly] = useState<any>(null);
  const [pillars, setPillars] = useState<any[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, FieldValue>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [weeklyData, pillarsData] = await Promise.all([
        request(`/weeklies/${id}`),
        request('/pillars'),
      ]);

      setWeekly(weeklyData);
      setPillars(pillarsData);

      // Initialize field values from weekly data
      const initialValues: Record<string, FieldValue> = {};
      weeklyData.pillar_reviews.forEach((review: any) => {
        review.field_values.forEach((fv: any) => {
          initialValues[fv.field_id] = fv;
        });
      });
      setFieldValues(initialValues);
    } catch (error) {
      console.error('Error loading data:', error);
      Alert.alert('Error', 'No se pudo cargar la revisión');
    } finally {
      setLoading(false);
    }
  };

  const updateFieldValue = (fieldId: string, value: any, isDraft: boolean = false) => {
    setFieldValues((prev) => ({
      ...prev,
      [fieldId]: {
        ...prev[fieldId],
        field_id: fieldId,
        value,
        is_draft: isDraft,
      },
    }));
  };

  const toggleTaskGeneration = (fieldId: string) => {
    setFieldValues((prev) => ({
      ...prev,
      [fieldId]: {
        ...prev[fieldId],
        generates_task: !prev[fieldId]?.generates_task,
      },
    }));
  };

  const updateTaskConfig = (fieldId: string, key: string, value: any) => {
    setFieldValues((prev) => ({
      ...prev,
      [fieldId]: {
        ...prev[fieldId],
        [key]: value,
      },
    }));
  };

  const handleSave = async () => {
    try {
      setLoading(true);

      // Organize field values by pillar
      const pillarReviews = pillars.map((pillar) => ({
        pillar_id: pillar.id,
        field_values: pillar.fields
          .map((field: any) => fieldValues[field.id])
          .filter(Boolean),
      }));

      // Update weekly
      await request(`/weeklies/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          pillar_reviews: pillarReviews,
          completed: true,
        }),
      });

      // Create tasks for fields that need them
      const createdTasks = [];
      for (const pillar of pillars) {
        for (const field of pillar.fields) {
          const fv = fieldValues[field.id];
          if (fv?.generates_task && fv.task_frequency && fv.task_duration) {
            const task = await request('/tasks', {
              method: 'POST',
              body: JSON.stringify({
                weekly_id: id,
                pillar_id: pillar.id,
                field_id: field.id,
                name: fv.task_name || field.name,
                duration: fv.task_duration,
                frequency: fv.task_frequency,
              }),
            });
            createdTasks.push(task);
          }
        }
      }

      if (createdTasks.length > 0) {
        // Navigate to task planning for the first task
        Alert.alert('¡Éxito!', 'Revisión guardada. Ahora planifica tus tareas.', [
          {
            text: 'Planificar Ahora',
            onPress: () => router.push(`/tareas/${createdTasks[0].id}`),
          },
          {
            text: 'Después',
            onPress: () => router.back(),
          },
        ]);
      } else {
        Alert.alert('Éxito', 'Revisión semanal guardada correctamente');
        router.back();
      }
    } catch (error) {
      console.error('Error saving weekly:', error);
      Alert.alert('Error', 'No se pudo guardar la revisión');
    } finally {
      setLoading(false);
    }
  };

  const renderField = (pillar: any, field: any) => {
    const fieldValue = fieldValues[field.id];
    const value = fieldValue?.value ?? '';
    const isDraft = fieldValue?.is_draft ?? false;

    switch (field.type) {
      case 'section':
        return (
          <View key={field.id} style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{field.name}</Text>
          </View>
        );

      case 'number':
        return (
          <View key={field.id} style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>{field.name}</Text>
            {field.unit && <Text style={styles.fieldUnit}>({field.unit})</Text>}
            {field.goal && (
              <Text style={styles.fieldGoal}>Objetivo: {field.goal}</Text>
            )}
            <TextInput
              style={[
                styles.input,
                isDraft && styles.inputDraft,
              ]}
              placeholder={isDraft ? `${value} (borrador)` : 'Ingresa valor'}
              placeholderTextColor={isDraft ? Colors.dark.textDraft : Colors.dark.textSecondary}
              value={value.toString()}
              onChangeText={(text) => updateFieldValue(field.id, text, false)}
              keyboardType="numeric"
            />

            {/* Task generation options */}
            <View style={styles.taskSection}>
              <View style={styles.taskHeader}>
                <Ionicons name="calendar" size={16} color={Colors.dark.primary} />
                <Text style={styles.taskLabel}>Generar tarea</Text>
                <Switch
                  value={fieldValue?.generates_task || false}
                  onValueChange={() => toggleTaskGeneration(field.id)}
                  trackColor={{ false: Colors.dark.border, true: Colors.dark.primary }}
                />
              </View>

              {fieldValue?.generates_task && (
                <View style={styles.taskConfig}>
                  <View style={styles.taskRow}>
                    <Text style={styles.taskConfigLabel}>Nombre:</Text>
                    <TextInput
                      style={styles.taskInput}
                      placeholder={field.name}
                      placeholderTextColor={Colors.dark.textSecondary}
                      value={fieldValue.task_name || ''}
                      onChangeText={(text) => updateTaskConfig(field.id, 'task_name', text)}
                    />
                  </View>
                  <View style={styles.taskRow}>
                    <Text style={styles.taskConfigLabel}>Duración (min):</Text>
                    <TextInput
                      style={styles.taskInputSmall}
                      placeholder="30"
                      placeholderTextColor={Colors.dark.textSecondary}
                      value={fieldValue.task_duration?.toString() || ''}
                      onChangeText={(text) => updateTaskConfig(field.id, 'task_duration', parseInt(text) || 0)}
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={styles.taskRow}>
                    <Text style={styles.taskConfigLabel}>Veces/semana:</Text>
                    <TextInput
                      style={styles.taskInputSmall}
                      placeholder="3"
                      placeholderTextColor={Colors.dark.textSecondary}
                      value={fieldValue.task_frequency?.toString() || ''}
                      onChangeText={(text) => updateTaskConfig(field.id, 'task_frequency', parseInt(text) || 0)}
                      keyboardType="numeric"
                    />
                  </View>
                </View>
              )}
            </View>
          </View>
        );

      case 'text':
        return (
          <View key={field.id} style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>{field.name}</Text>
            <TextInput
              style={[
                styles.textArea,
                isDraft && styles.inputDraft,
              ]}
              placeholder={isDraft ? 'Texto heredado...' : 'Escribe tu reflexión'}
              placeholderTextColor={isDraft ? Colors.dark.textDraft : Colors.dark.textSecondary}
              value={value.toString()}
              onChangeText={(text) => updateFieldValue(field.id, text, false)}
              multiline
              numberOfLines={4}
            />
          </View>
        );

      case 'check':
        return (
          <View key={field.id} style={styles.fieldContainer}>
            <View style={styles.checkRow}>
              <TouchableOpacity
                onPress={() => updateFieldValue(field.id, !value, false)}
                style={styles.checkbox}
              >
                {value && (
                  <Ionicons name="checkmark" size={20} color={Colors.dark.primary} />
                )}
              </TouchableOpacity>
              <Text style={styles.fieldLabel}>{field.name}</Text>
            </View>
          </View>
        );

      default:
        return null;
    }
  };

  if (loading || !weekly) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.loadingText}>Cargando...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={Colors.dark.text} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.title}>Revisión Semanal</Text>
            <Text style={styles.subtitle}>
              {format(new Date(weekly.week_start), "d MMM", { locale: es })} -{' '}
              {format(new Date(weekly.week_end), "d MMM yyyy", { locale: es })}
            </Text>
          </View>
          <TouchableOpacity onPress={handleSave} disabled={loading}>
            <Ionicons name="checkmark" size={28} color={Colors.dark.success} />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.scrollView}>
          {pillars.map((pillar) => (
            <View key={pillar.id} style={styles.pillarSection}>
              <View style={styles.pillarHeader}>
                <View style={[styles.pillarIcon, { backgroundColor: pillar.color }]}>
                  <Ionicons name={pillar.icon} size={24} color="white" />
                </View>
                <Text style={styles.pillarName}>{pillar.name}</Text>
              </View>

              {pillar.fields.length === 0 ? (
                <View style={styles.emptyFields}>
                  <Text style={styles.emptyText}>
                    No hay campos configurados para este pilar
                  </Text>
                </View>
              ) : (
                pillar.fields.map((field: any) => renderField(pillar, field))
              )}
            </View>
          ))}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            onPress={handleSave}
            style={styles.saveButton}
            disabled={loading}
          >
            <Text style={styles.saveButtonText}>
              {loading ? 'Guardando...' : 'Guardar y Planificar Tareas'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.dark.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.dark.border,
  },
  backButton: {
    padding: 4,
  },
  headerCenter: {
    flex: 1,
    marginLeft: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: Colors.dark.text,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    marginTop: 2,
  },
  loadingText: {
    fontSize: 16,
    color: Colors.dark.textSecondary,
    textAlign: 'center',
    marginTop: 40,
  },
  scrollView: {
    flex: 1,
  },
  pillarSection: {
    marginVertical: 16,
  },
  pillarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  pillarIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  pillarName: {
    fontSize: 20,
    fontWeight: '600',
    color: Colors.dark.text,
  },
  emptyFields: {
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    textAlign: 'center',
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Colors.dark.card,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.text,
  },
  fieldContainer: {
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  fieldLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.text,
    marginBottom: 8,
  },
  fieldUnit: {
    fontSize: 13,
    color: Colors.dark.textSecondary,
    marginTop: -4,
    marginBottom: 4,
  },
  fieldGoal: {
    fontSize: 13,
    color: Colors.dark.primary,
    marginBottom: 8,
  },
  input: {
    backgroundColor: Colors.dark.card,
    borderRadius: 8,
    padding: 16,
    fontSize: 16,
    color: Colors.dark.text,
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  inputDraft: {
    borderColor: Colors.dark.textDraft,
    fontStyle: 'italic',
  },
  textArea: {
    backgroundColor: Colors.dark.card,
    borderRadius: 8,
    padding: 16,
    fontSize: 16,
    color: Colors.dark.text,
    minHeight: 100,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.dark.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  taskSection: {
    marginTop: 12,
    padding: 12,
    backgroundColor: Colors.dark.card,
    borderRadius: 8,
  },
  taskHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  taskLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: Colors.dark.text,
  },
  taskConfig: {
    marginTop: 12,
    gap: 8,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  taskConfigLabel: {
    fontSize: 13,
    color: Colors.dark.textSecondary,
    width: 120,
  },
  taskInput: {
    flex: 1,
    backgroundColor: Colors.dark.background,
    borderRadius: 6,
    padding: 10,
    fontSize: 14,
    color: Colors.dark.text,
  },
  taskInputSmall: {
    width: 80,
    backgroundColor: Colors.dark.background,
    borderRadius: 6,
    padding: 10,
    fontSize: 14,
    color: Colors.dark.text,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.border,
  },
  saveButton: {
    backgroundColor: Colors.dark.primary,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
});
