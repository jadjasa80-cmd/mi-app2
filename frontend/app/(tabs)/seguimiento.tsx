import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Colors from '../../constants/Colors';
import { useStore } from '../../store/useStore';
import { useApi } from '../../hooks/useApi';

export default function SeguimientoScreen() {
  const { weeklies, setWeeklies, currentWeekly, setCurrentWeekly, pillars } = useStore();
  const { request } = useApi();
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadWeeklies();
  }, []);

  const loadWeeklies = async () => {
    try {
      const data = await request('/weeklies');
      setWeeklies(data);
      if (data.length > 0) {
        setCurrentWeekly(data[0]);
      }
    } catch (error) {
      console.error('Error loading weeklies:', error);
    }
  };

  const handleCreateWeekly = async () => {
    setLoading(true);
    try {
      const now = new Date();
      const weekStart = new Date(now.setDate(now.getDate() - now.getDay() + 1));
      weekStart.setHours(0, 0, 0, 0);
      
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);
      weekEnd.setHours(23, 59, 59, 999);

      const newWeekly = await request('/weeklies', {
        method: 'POST',
        body: JSON.stringify({
          week_start: weekStart.toISOString(),
          week_end: weekEnd.toISOString(),
        }),
      });

      await loadWeeklies();
      // Navigate to the new weekly
      router.push(`/seguimiento/${newWeekly.id}`);
    } catch (error) {
      console.error('Error creating weekly:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenWeekly = (weekly: any) => {
    router.push(`/seguimiento/${weekly.id}`);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Seguimiento</Text>
        <TouchableOpacity onPress={handleCreateWeekly} disabled={loading}>
          <Ionicons name="add" size={28} color={Colors.dark.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView}>
        {weeklies.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="checkmark-circle-outline" size={64} color={Colors.dark.textSecondary} />
            <Text style={styles.emptyText}>No hay revisiones semanales</Text>
            <Text style={styles.emptySubtext}>Crea tu primera revisión para comenzar</Text>
            <TouchableOpacity
              onPress={handleCreateWeekly}
              style={styles.createButton}
              disabled={loading}
            >
              <Text style={styles.createButtonText}>Nueva Revisión Semanal</Text>
            </TouchableOpacity>
          </View>
        ) : (
          weeklies.map((weekly) => {
            const weekStart = new Date(weekly.week_start);
            const weekEnd = new Date(weekly.week_end);
            const totalFields = weekly.pillar_reviews.reduce(
              (sum: number, review: any) => sum + review.field_values.length,
              0
            );
            const filledFields = weekly.pillar_reviews.reduce(
              (sum: number, review: any) =>
                sum + review.field_values.filter((fv: any) => !fv.is_draft).length,
              0
            );

            return (
              <TouchableOpacity
                key={weekly.id}
                style={styles.weeklyCard}
                onPress={() => handleOpenWeekly(weekly)}
              >
                <View style={styles.weeklyHeader}>
                  <View style={styles.weeklyInfo}>
                    <Text style={styles.weeklyTitle}>
                      Semana {weekStart.toLocaleDateString('es', { day: 'numeric', month: 'short' })} -{' '}
                      {weekEnd.toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </Text>
                    <Text style={styles.weeklySubtitle}>
                      {weekly.pillar_reviews.length} pilares • {filledFields}/{totalFields} campos completados
                    </Text>
                  </View>
                  <View style={styles.weeklyStatus}>
                    {weekly.completed ? (
                      <Ionicons name="checkmark-circle" size={24} color={Colors.dark.success} />
                    ) : (
                      <Ionicons name="time" size={24} color={Colors.dark.warning} />
                    )}
                  </View>
                </View>
                {!weekly.completed && (
                  <View style={styles.progressContainer}>
                    <View style={styles.progressBar}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${totalFields > 0 ? (filledFields / totalFields) * 100 : 0}%`,
                          },
                        ]}
                      />
                    </View>
                    <Text style={styles.progressText}>
                      {totalFields > 0 ? Math.round((filledFields / totalFields) * 100) : 0}%
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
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
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: Colors.dark.text,
  },
  scrollView: {
    flex: 1,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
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
    marginBottom: 24,
  },
  createButton: {
    backgroundColor: Colors.dark.primary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
  },
  createButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
  weeklyCard: {
    backgroundColor: Colors.dark.card,
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 16,
    borderRadius: 12,
  },
  weeklyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  weeklyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.text,
    marginBottom: 4,
  },
  weeklySubtitle: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
  },
  weeklyStatus: {
    marginLeft: 12,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 12,
  },
  progressBar: {
    flex: 1,
    height: 6,
    backgroundColor: Colors.dark.background,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.dark.primary,
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.dark.primary,
    minWidth: 40,
  },
});