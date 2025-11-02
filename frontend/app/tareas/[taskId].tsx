import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../constants/Colors';
import { useApi } from '../../hooks/useApi';
import { format, addMinutes, startOfDay, addDays, setHours, setMinutes } from 'date-fns';
import { es } from 'date-fns/locale';

interface TimeSlot {
  start: Date;
  end: Date;
  available: boolean;
}

export default function TaskPlanningScreen() {
  const { taskId } = useLocalSearchParams();
  const router = useRouter();
  const { request } = useApi();

  const [task, setTask] = useState<any>(null);
  const [pillar, setPillar] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [suggestedSlots, setSuggestedSlots] = useState<TimeSlot[]>([]);
  const [selectedSlots, setSelectedSlots] = useState<Date[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      
      const tasks = await request('/tasks');
      const taskData = tasks.find((t: any) => t.id === taskId);
      
      if (!taskData) {
        Alert.alert('Error', 'Tarea no encontrada');
        router.back();
        return;
      }
      
      setTask(taskData);

      const pillarData = await request(`/pillars/${taskData.pillar_id}`);
      setPillar(pillarData);

      const eventsData = await request('/calendar');
      setEvents(eventsData);

      const slots = generateAvailableSlots(taskData, eventsData);
      setSuggestedSlots(slots);
    } catch (error) {
      console.error('Error loading task:', error);
      Alert.alert('Error', 'No se pudo cargar la tarea');
    } finally {
      setLoading(false);
    }
  };

  const generateAvailableSlots = (task: any, existingEvents: any[]): TimeSlot[] => {
    const slots: TimeSlot[] = [];
    const duration = task.duration;

    const today = startOfDay(new Date());
    
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const currentDay = addDays(today, dayOffset);
      
      for (let hour = 8; hour < 22; hour++) {
        for (let minute = 0; minute < 60; minute += 30) {
          const slotStart = setMinutes(setHours(currentDay, hour), minute);
          const slotEnd = addMinutes(slotStart, duration);

          if (slotEnd.getHours() >= 22) continue;

          const hasConflict = existingEvents.some((event) => {
            const eventStart = new Date(event.start);
            const eventEnd = new Date(event.end);
            
            return (
              (slotStart >= eventStart && slotStart < eventEnd) ||
              (slotEnd > eventStart && slotEnd <= eventEnd) ||
              (slotStart <= eventStart && slotEnd >= eventEnd)
            );
          });

          slots.push({
            start: slotStart,
            end: slotEnd,
            available: !hasConflict,
          });
        }
      }
    }

    return slots.filter((slot) => slot.available);
  };

  const toggleSlotSelection = (slotStart: Date) => {
    const isSelected = selectedSlots.some((s) => s.getTime() === slotStart.getTime());
    
    if (isSelected) {
      setSelectedSlots(selectedSlots.filter((s) => s.getTime() !== slotStart.getTime()));
    } else {
      if (selectedSlots.length >= task.frequency) {
        Alert.alert(
          'Límite alcanzado',
          `Ya has seleccionado ${task.frequency} huecos para esta tarea`
        );
        return;
      }
      setSelectedSlots([...selectedSlots, slotStart]);
    }
  };

  const handleConfirm = async () => {
    if (selectedSlots.length !== task.frequency) {
      Alert.alert(
        'Selección incompleta',
        `Debes seleccionar exactamente ${task.frequency} huecos`
      );
      return;
    }

    try {
      setLoading(true);

      const eventIds: string[] = [];
      for (const slot of selectedSlots) {
        const slotEnd = addMinutes(slot, task.duration);
        const event = await request('/calendar', {
          method: 'POST',
          body: JSON.stringify({
            task_id: task.id,
            title: task.name,
            start: slot.toISOString(),
            end: slotEnd.toISOString(),
            pillar_id: task.pillar_id,
          }),
        });
        eventIds.push(event.id);
      }

      await request(`/tasks/${task.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          calendar_events: eventIds,
        }),
      });

      Alert.alert('¡Éxito!', 'Tareas planificadas en el calendario', [
        {
          text: 'Ver Calendario',
          onPress: () => router.push('/(tabs)/calendario'),
        },
      ]);
    } catch (error) {
      console.error('Error creating events:', error);
      Alert.alert('Error', 'No se pudieron crear los eventos');
    } finally {
      setLoading(false);
    }
  };

  const groupSlotsByDay = () => {
    const grouped: Record<string, TimeSlot[]> = {};
    
    suggestedSlots.forEach((slot) => {
      const dayKey = format(slot.start, 'yyyy-MM-dd');
      if (!grouped[dayKey]) {
        grouped[dayKey] = [];
      }
      grouped[dayKey].push(slot);
    });

    return grouped;
  };

  if (loading || !task) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.loadingText}>Cargando...</Text>
      </SafeAreaView>
    );
  }

  const groupedSlots = groupSlotsByDay();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color={Colors.dark.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title}>Planificar Tarea</Text>
          <Text style={styles.subtitle}>{task.name}</Text>
        </View>
      </View>

      <View style={styles.infoCard}>
        <View style={styles.infoRow}>
          {pillar && (
            <View style={[styles.pillarBadge, { backgroundColor: pillar.color }]}>
              <Ionicons name={pillar.icon} size={16} color="white" />
              <Text style={styles.pillarBadgeText}>{pillar.name}</Text>
            </View>
          )}
        </View>
        <View style={styles.taskInfo}>
          <View style={styles.taskInfoItem}>
            <Ionicons name="time" size={16} color={Colors.dark.textSecondary} />
            <Text style={styles.taskInfoText}>{task.duration} min</Text>
          </View>
          <View style={styles.taskInfoItem}>
            <Ionicons name="repeat" size={16} color={Colors.dark.textSecondary} />
            <Text style={styles.taskInfoText}>{task.frequency}x por semana</Text>
          </View>
        </View>
        <View style={styles.selectionCounter}>
          <Text style={styles.selectionText}>
            Seleccionados: {selectedSlots.length}/{task.frequency}
          </Text>
        </View>
      </View>

      <ScrollView style={styles.scrollView}>
        <Text style={styles.sectionTitle}>Huecos disponibles (verdes)</Text>
        {suggestedSlots.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="calendar-outline" size={64} color={Colors.dark.textSecondary} />
            <Text style={styles.emptyText}>No hay huecos disponibles</Text>
            <Text style={styles.emptySubtext}>
              Intenta liberar espacio en tu calendario
            </Text>
          </View>
        ) : (
          Object.entries(groupedSlots).map(([dayKey, slots]) => {
            const dayDate = new Date(dayKey);
            return (
              <View key={dayKey} style={styles.daySection}>
                <Text style={styles.dayTitle}>
                  {format(dayDate, "EEEE, d 'de' MMMM", { locale: es })}
                </Text>
                <View style={styles.slotsContainer}>
                  {slots.slice(0, 12).map((slot, index) => {
                    const isSelected = selectedSlots.some(
                      (s) => s.getTime() === slot.start.getTime()
                    );
                    return (
                      <TouchableOpacity
                        key={index}
                        onPress={() => toggleSlotSelection(slot.start)}
                        style={[
                          styles.slotChip,
                          isSelected && styles.slotChipSelected,
                        ]}
                      >
                        <Ionicons
                          name={isSelected ? 'checkmark-circle' : 'time-outline'}
                          size={16}
                          color={isSelected ? 'white' : Colors.dark.success}
                        />
                        <Text
                          style={[
                            styles.slotChipText,
                            isSelected && styles.slotChipTextSelected,
                          ]}
                        >
                          {format(slot.start, 'HH:mm')} - {format(slot.end, 'HH:mm')}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {selectedSlots.length > 0 && (
        <View style={styles.footer}>
          <TouchableOpacity
            onPress={handleConfirm}
            style={[
              styles.confirmButton,
              selectedSlots.length !== task.frequency && styles.confirmButtonDisabled,
            ]}
            disabled={selectedSlots.length !== task.frequency || loading}
          >
            <Text style={styles.confirmButtonText}>
              {loading ? 'Guardando...' : 'Confirmar y Crear Eventos'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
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
  infoCard: {
    backgroundColor: Colors.dark.card,
    margin: 16,
    padding: 16,
    borderRadius: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  pillarBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 6,
  },
  pillarBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: 'white',
  },
  taskInfo: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 12,
  },
  taskInfoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  taskInfoText: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
  },
  selectionCounter: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.border,
  },
  selectionText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.dark.primary,
  },
  scrollView: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.dark.text,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 16,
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
  daySection: {
    marginBottom: 24,
    paddingHorizontal: 16,
  },
  dayTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.text,
    marginBottom: 12,
    textTransform: 'capitalize',
  },
  slotsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.dark.success + '20',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.dark.success,
  },
  slotChipSelected: {
    backgroundColor: Colors.dark.primary,
    borderColor: Colors.dark.primary,
  },
  slotChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.dark.success,
  },
  slotChipTextSelected: {
    color: 'white',
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.border,
  },
  confirmButton: {
    backgroundColor: Colors.dark.primary,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  confirmButtonDisabled: {
    backgroundColor: Colors.dark.card,
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
});