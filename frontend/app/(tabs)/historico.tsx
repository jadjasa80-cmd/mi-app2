import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  Modal,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LineChart } from 'react-native-gifted-charts';
import Colors from '../../constants/Colors';
import { useStore } from '../../store/useStore';
import { useApi } from '../../hooks/useApi';

const { width } = Dimensions.get('window');

interface HistoricalField {
  field_id: string;
  field_name: string;
  pillar_id: string;
  pillar_name: string;
  pillar_color: string;
  unit?: string;
  still_exists: boolean;
}

export default function HistoricoScreen() {
  const { pillars } = useStore();
  const { request } = useApi();
  
  const [allFields, setAllFields] = useState<HistoricalField[]>([]);
  const [selectedFields, setSelectedFields] = useState<Set<string>>(new Set());
  const [historicalData, setHistoricalData] = useState<Record<string, any[]>>({});
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);

  useEffect(() => {
    loadAllFields();
  }, []);

  useEffect(() => {
    if (selectedFields.size > 0) {
      loadHistoricalData();
    }
  }, [selectedFields]);

  const loadAllFields = async () => {
    try {
      const data = await request('/historical/fields/all');
      const fields = data?.fields || [];
      setAllFields(fields);
      
      // Select first field by default
      if (fields.length > 0) {
        setSelectedFields(new Set([fields[0].field_id]));
      }
    } catch (error) {
      console.error('Error loading fields:', error);
      setAllFields([]);
    }
  };

  const loadHistoricalData = async () => {
    try {
      const dataPromises = Array.from(selectedFields).map(async (fieldId) => {
        const field = allFields.find((f) => f.field_id === fieldId);
        if (!field) return null;
        
        const data = await request(`/historical/${field.pillar_id}/${fieldId}`);
        return { fieldId, data: data.data };
      });

      const results = await Promise.all(dataPromises);
      const dataMap: Record<string, any[]> = {};
      
      results.forEach((result) => {
        if (result) {
          dataMap[result.fieldId] = result.data;
        }
      });

      setHistoricalData(dataMap);
    } catch (error) {
      console.error('Error loading historical data:', error);
    }
  };

  const toggleFieldSelection = (fieldId: string) => {
    const newSelection = new Set(selectedFields);
    if (newSelection.has(fieldId)) {
      if (newSelection.size > 1) {
        newSelection.delete(fieldId);
      }
    } else {
      if (newSelection.size < 3) {
        newSelection.add(fieldId);
      }
    }
    setSelectedFields(newSelection);
  };

  const getChartData = (fieldId: string) => {
    const data = historicalData[fieldId] || [];
    if (data.length === 0) return [];
    
    return data.map((point: any) => ({
      value: parseFloat(point.value) || 0,
      label: new Date(point.date).toLocaleDateString('es', { month: 'short', day: 'numeric' }),
    }));
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Histórico</Text>
        <TouchableOpacity onPress={() => setSettingsModalVisible(true)}>
          <Ionicons name="settings" size={24} color={Colors.dark.primary} />
        </TouchableOpacity>
      </View>

      {allFields.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="bar-chart-outline" size={64} color={Colors.dark.textSecondary} />
          <Text style={styles.emptyText}>No hay datos históricos</Text>
          <Text style={styles.emptySubtext}>Crea pilares y completa revisiones</Text>
        </View>
      ) : (
        <ScrollView style={styles.scrollView}>
          {selectedFields.size === 0 ? (
            <View style={styles.noSelectionState}>
              <Ionicons name="eye-off-outline" size={48} color={Colors.dark.textSecondary} />
              <Text style={styles.noSelectionText}>No hay campos seleccionados</Text>
              <Text style={styles.noSelectionSubtext}>
                Toca el engranaje para seleccionar campos
              </Text>
            </View>
          ) : (
            Array.from(selectedFields).map((fieldId) => {
              const field = allFields.find((f) => f.field_id === fieldId);
              if (!field) return null;

              const data = getChartData(fieldId);

              return (
                <View key={fieldId} style={styles.chartContainer}>
                  <View style={styles.chartHeader}>
                    <View style={[styles.colorDot, { backgroundColor: field.pillar_color }]} />
                    <View style={styles.chartTitleContainer}>
                      <Text style={styles.chartTitle}>
                        {field.field_name}
                        {field.unit && ` (${field.unit})`}
                      </Text>
                      <Text style={styles.chartSubtitle}>{field.pillar_name}</Text>
                    </View>
                    {!field.still_exists && (
                      <View style={styles.deletedBadge}>
                        <Text style={styles.deletedBadgeText}>Eliminado</Text>
                      </View>
                    )}
                  </View>

                  {data.length === 0 ? (
                    <View style={styles.noDataContainer}>
                      <Text style={styles.noDataText}>No hay datos disponibles</Text>
                    </View>
                  ) : (
                    <View style={styles.chart}>
                      <LineChart
                        data={data}
                        width={width - 64}
                        height={200}
                        spacing={Math.max(50, (width - 64) / Math.min(data.length, 7))}
                        color={field.pillar_color}
                        thickness={3}
                        startFillColor={field.pillar_color}
                        endFillColor={Colors.dark.background}
                        startOpacity={0.3}
                        endOpacity={0.1}
                        initialSpacing={10}
                        noOfSections={4}
                        yAxisColor={Colors.dark.border}
                        xAxisColor={Colors.dark.border}
                        yAxisTextStyle={{ color: Colors.dark.textSecondary, fontSize: 10 }}
                        xAxisLabelTextStyle={{ color: Colors.dark.textSecondary, fontSize: 10 }}
                        hideRules
                        curved
                      />
                    </View>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      <Modal visible={settingsModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Seleccionar Campos</Text>
              <TouchableOpacity onPress={() => setSettingsModalVisible(false)}>
                <Ionicons name="close" size={24} color={Colors.dark.text} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSubtitle}>
              Selecciona hasta 3 campos para visualizar
            </Text>

            <ScrollView style={styles.fieldsList}>
              {allFields.map((field) => (
                <TouchableOpacity
                  key={field.field_id}
                  style={styles.fieldItem}
                  onPress={() => toggleFieldSelection(field.field_id)}
                >
                  <View style={styles.fieldItemLeft}>
                    <View
                      style={[styles.fieldColorDot, { backgroundColor: field.pillar_color }]}
                    />
                    <View style={styles.fieldItemInfo}>
                      <Text style={styles.fieldItemName}>{field.field_name}</Text>
                      <Text style={styles.fieldItemPillar}>{field.pillar_name}</Text>
                    </View>
                    {!field.still_exists && (
                      <View style={styles.fieldDeletedBadge}>
                        <Ionicons name="trash" size={12} color={Colors.dark.error} />
                      </View>
                    )}
                  </View>
                  <Switch
                    value={selectedFields.has(field.field_id)}
                    onValueChange={() => toggleFieldSelection(field.field_id)}
                    trackColor={{ false: Colors.dark.border, true: Colors.dark.primary }}
                    disabled={
                      !selectedFields.has(field.field_id) && selectedFields.size >= 3
                    }
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity
              onPress={() => setSettingsModalVisible(false)}
              style={styles.doneButton}
            >
              <Text style={styles.doneButtonText}>Hecho</Text>
            </TouchableOpacity>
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
  },
  noSelectionState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
  },
  noSelectionText: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.dark.textSecondary,
    marginTop: 16,
  },
  noSelectionSubtext: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    marginTop: 8,
    textAlign: 'center',
  },
  chartContainer: {
    backgroundColor: Colors.dark.card,
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    borderRadius: 12,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 12,
  },
  chartTitleContainer: {
    flex: 1,
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.text,
  },
  chartSubtitle: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    marginTop: 2,
  },
  deletedBadge: {
    backgroundColor: Colors.dark.error + '20',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  deletedBadgeText: {
    fontSize: 12,
    color: Colors.dark.error,
    fontWeight: '600',
  },
  chart: {
    marginTop: 8,
  },
  noDataContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  noDataText: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.textSecondary,
  },
  noDataSubtext: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    marginTop: 8,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: Colors.dark.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: Colors.dark.text,
  },
  modalSubtitle: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  fieldsList: {
    maxHeight: 400,
  },
  fieldItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.dark.border,
  },
  fieldItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  fieldColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 12,
  },
  fieldItemInfo: {
    flex: 1,
  },
  fieldItemName: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.dark.text,
  },
  fieldItemPillar: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    marginTop: 2,
  },
  fieldDeletedBadge: {
    marginLeft: 8,
    marginRight: 12,
  },
  doneButton: {
    backgroundColor: Colors.dark.primary,
    marginHorizontal: 20,
    marginVertical: 20,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  doneButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
});