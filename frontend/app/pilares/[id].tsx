import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../constants/Colors';
import { useApi } from '../../hooks/useApi';

type FieldType = 'number' | 'text' | 'check' | 'table' | 'section';

interface FieldConfig {
  id: string;
  type: FieldType;
  name: string;
  unit?: string;
  goal?: number;
  order: number;
  visible: boolean;
  maintain_previous: boolean;
  generates_task: boolean;
  task_duration?: number;
  task_frequency?: number;
  task_name_template?: string;
  table_columns?: string[];
}

export default function EditPillarScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { request } = useApi();
  
  const [pillar, setPillar] = useState<any>(null);
  const [fields, setFields] = useState<FieldConfig[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingField, setEditingField] = useState<FieldConfig | null>(null);
  
  // Form state
  const [fieldType, setFieldType] = useState<FieldType>('number');
  const [fieldName, setFieldName] = useState('');
  const [fieldUnit, setFieldUnit] = useState('');
  const [fieldGoal, setFieldGoal] = useState('');
  const [maintainPrevious, setMaintainPrevious] = useState(true);

  useEffect(() => {
    loadPillar();
  }, []);

  const loadPillar = async () => {
    try {
      const data = await request(`/pillars/${id}`);
      setPillar(data);
      setFields(data.fields || []);
    } catch (error) {
      console.error('Error loading pillar:', error);
      Alert.alert('Error', 'No se pudo cargar el pilar');
    }
  };

  const handleAddField = () => {
    setEditingField(null);
    setFieldType('number');
    setFieldName('');
    setFieldUnit('');
    setFieldGoal('');
    setMaintainPrevious(true);
    setModalVisible(true);
  };

  const handleEditField = (field: FieldConfig) => {
    setEditingField(field);
    setFieldType(field.type);
    setFieldName(field.name);
    setFieldUnit(field.unit || '');
    setFieldGoal(field.goal?.toString() || '');
    setMaintainPrevious(field.maintain_previous);
    setModalVisible(true);
  };

  const handleSaveField = async () => {
    if (!fieldName.trim()) {
      Alert.alert('Error', 'El nombre del campo es requerido');
      return;
    }

    const newField: FieldConfig = {
      id: editingField?.id || `field_${Date.now()}`,
      type: fieldType,
      name: fieldName,
      unit: fieldUnit || undefined,
      goal: fieldGoal ? parseFloat(fieldGoal) : undefined,
      order: editingField?.order ?? fields.length,
      visible: true,
      maintain_previous: maintainPrevious,
      generates_task: false,
    };

    let updatedFields;
    if (editingField) {
      updatedFields = fields.map((f) => (f.id === editingField.id ? newField : f));
    } else {
      updatedFields = [...fields, newField];
    }

    try {
      await request(`/pillars/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ fields: updatedFields }),
      });
      setFields(updatedFields);
      setModalVisible(false);
    } catch (error) {
      console.error('Error saving field:', error);
      Alert.alert('Error', 'No se pudo guardar el campo');
    }
  };

  const handleDeleteField = async (fieldId: string) => {
    Alert.alert('Eliminar Campo', '¿Estás seguro?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          const updatedFields = fields.filter((f) => f.id !== fieldId);
          try {
            await request(`/pillars/${id}`, {
              method: 'PUT',
              body: JSON.stringify({ fields: updatedFields }),
            });
            setFields(updatedFields);
          } catch (error) {
            console.error('Error deleting field:', error);
          }
        },
      },
    ]);
  };

  if (!pillar) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.loadingText}>Cargando...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color={Colors.dark.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={[styles.pillarIcon, { backgroundColor: pillar.color }]}>
            <Ionicons name={pillar.icon} size={24} color="white" />
          </View>
          <Text style={styles.title}>{pillar.name}</Text>
        </View>
        <TouchableOpacity onPress={handleAddField}>
          <Ionicons name="add" size={28} color={Colors.dark.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView}>
        <Text style={styles.sectionTitle}>Campos de seguimiento</Text>
        {fields.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="list-outline" size={64} color={Colors.dark.textSecondary} />
            <Text style={styles.emptyText}>No hay campos configurados</Text>
            <Text style={styles.emptySubtext}>
              Agrega campos para hacer seguimiento en tus revisiones semanales
            </Text>
          </View>
        ) : (
          fields.map((field, index) => (
            <TouchableOpacity
              key={field.id}
              style={styles.fieldCard}
              onPress={() => handleEditField(field)}
            >
              <View style={styles.fieldContent}>
                <View style={styles.fieldHeader}>
                  <View style={styles.fieldTypeIcon}>
                    <Ionicons
                      name={
                        field.type === 'number' ? 'calculator' :
                        field.type === 'text' ? 'text' :
                        field.type === 'check' ? 'checkmark-circle' :
                        field.type === 'table' ? 'grid' : 'bookmark'
                      }
                      size={20}
                      color={pillar.color}
                    />
                  </View>
                  <View style={styles.fieldInfo}>
                    <Text style={styles.fieldName}>{field.name}</Text>
                    <View style={styles.fieldMeta}>
                      <Text style={styles.fieldMetaText}>
                        {field.type === 'number' && field.unit && `Unidad: ${field.unit}`}
                        {field.type === 'number' && field.goal && ` • Objetivo: ${field.goal}`}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => handleDeleteField(field.id)}
                style={styles.deleteButton}
              >
                <Ionicons name="trash" size={20} color={Colors.dark.error} />
              </TouchableOpacity>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {editingField ? 'Editar Campo' : 'Nuevo Campo'}
                </Text>
                <TouchableOpacity onPress={() => setModalVisible(false)}>
                  <Ionicons name="close" size={24} color={Colors.dark.text} />
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Tipo de campo</Text>
              <View style={styles.typeGrid}>
                {['number', 'text', 'check', 'section'].map((type) => (
                  <TouchableOpacity
                    key={type}
                    onPress={() => setFieldType(type as FieldType)}
                    style={[
                      styles.typeOption,
                      fieldType === type && styles.typeOptionSelected,
                    ]}
                  >
                    <Ionicons
                      name={
                        type === 'number' ? 'calculator' :
                        type === 'text' ? 'text' :
                        type === 'check' ? 'checkmark-circle' : 'bookmark'
                      }
                      size={24}
                      color={fieldType === type ? Colors.dark.primary : Colors.dark.textSecondary}
                    />
                    <Text
                      style={[
                        styles.typeLabel,
                        fieldType === type && styles.typeLabelSelected,
                      ]}
                    >
                      {type === 'number' ? 'Número' :
                       type === 'text' ? 'Texto' :
                       type === 'check' ? 'Check' : 'Sección'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Nombre</Text>
              <TextInput
                style={styles.input}
                placeholder="Ej: Peso corporal, Entrenamientos..."
                placeholderTextColor={Colors.dark.textSecondary}
                value={fieldName}
                onChangeText={setFieldName}
              />

              {fieldType === 'number' && (
                <>
                  <Text style={styles.label}>Unidad (opcional)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ej: kg, €, veces..."
                    placeholderTextColor={Colors.dark.textSecondary}
                    value={fieldUnit}
                    onChangeText={setFieldUnit}
                  />

                  <Text style={styles.label}>Objetivo (opcional)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ej: 75, 3000..."
                    placeholderTextColor={Colors.dark.textSecondary}
                    value={fieldGoal}
                    onChangeText={setFieldGoal}
                    keyboardType="numeric"
                  />
                </>
              )}

              <View style={styles.switchRow}>
                <View style={styles.switchLabel}>
                  <Text style={styles.label}>Mantener valor anterior</Text>
                  <Text style={styles.switchDescription}>
                    Hereda el valor de la semana anterior
                  </Text>
                </View>
                <Switch
                  value={maintainPrevious}
                  onValueChange={setMaintainPrevious}
                  trackColor={{ false: Colors.dark.border, true: Colors.dark.primary }}
                />
              </View>

              <TouchableOpacity onPress={handleSaveField} style={styles.saveButton}>
                <Text style={styles.saveButtonText}>Guardar Campo</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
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
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 12,
  },
  pillarIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: Colors.dark.text,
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
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.dark.text,
    marginTop: 24,
    marginBottom: 16,
    paddingHorizontal: 16,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
    paddingHorizontal: 32,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.dark.textSecondary,
    marginTop: 16,
  },
  emptySubtext: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    marginTop: 8,
    textAlign: 'center',
  },
  fieldCard: {
    flexDirection: 'row',
    backgroundColor: Colors.dark.card,
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  fieldContent: {
    flex: 1,
  },
  fieldHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  fieldTypeIcon: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: Colors.dark.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  fieldInfo: {
    flex: 1,
  },
  fieldName: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.text,
    marginBottom: 4,
  },
  fieldMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  fieldMetaText: {
    fontSize: 13,
    color: Colors.dark.textSecondary,
  },
  taskBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.dark.primary + '20',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 8,
    alignSelf: 'flex-start',
    gap: 4,
  },
  taskBadgeText: {
    fontSize: 11,
    color: Colors.dark.primary,
    fontWeight: '600',
  },
  deleteButton: {
    padding: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: Colors.dark.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: Colors.dark.text,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.text,
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    backgroundColor: Colors.dark.background,
    borderRadius: 8,
    padding: 16,
    fontSize: 16,
    color: Colors.dark.text,
    marginBottom: 8,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
    gap: 12,
  },
  typeOption: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: Colors.dark.background,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  typeOptionSelected: {
    borderColor: Colors.dark.primary,
    backgroundColor: Colors.dark.primary + '10',
  },
  typeLabel: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    marginTop: 8,
  },
  typeLabelSelected: {
    color: Colors.dark.primary,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.dark.border,
  },
  switchLabel: {
    flex: 1,
    marginRight: 16,
  },
  switchDescription: {
    fontSize: 12,
    color: Colors.dark.textSecondary,
    marginTop: 2,
  },
  saveButton: {
    backgroundColor: Colors.dark.primary,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 8,
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
});
