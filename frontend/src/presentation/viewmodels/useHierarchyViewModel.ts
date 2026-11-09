import { useState, useCallback, useEffect } from 'react';
import { HierarchyPlant, HierarchyClient, HierarchyArea } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from '../components/Toast';

interface UseHierarchyViewModelProps {
  showToast: (message: string, type: ToastType) => void;
}

export function useHierarchyViewModel({ showToast }: UseHierarchyViewModelProps) {
  const [plants, setPlants] = useState<HierarchyPlant[]>([]);
  const [clients, setClients] = useState<HierarchyClient[]>([]);
  const [areas, setAreas] = useState<HierarchyArea[]>([]);
  const [loading, setLoading] = useState(false);

  const loadPlants = useCallback(async () => {
    setLoading(true);
    try {
      setPlants(await ApiService.getHierarchyPlants());
    } catch (e: any) {
      showToast(e.message || 'Error loading plants', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadPlants();
  }, [loadPlants]);

  const loadClients = useCallback(async (plantId: number) => {
    try {
      setClients(await ApiService.getHierarchyClients(plantId));
    } catch (e: any) {
      showToast(e.message || 'Error loading clients', 'error');
    }
  }, [showToast]);

  const loadAreas = useCallback(async (clientId: number) => {
    try {
      setAreas(await ApiService.getHierarchyAreas(clientId));
    } catch (e: any) {
      showToast(e.message || 'Error loading areas', 'error');
    }
  }, [showToast]);

  const createPlant = useCallback(async (name: string) => {
    try {
      const plant = await ApiService.createHierarchyPlant(name);
      setPlants(prev => [...prev, plant]);
      showToast(`Plant "${name}" created.`, 'success');
      return plant;
    } catch (e: any) {
      showToast(e.message || 'Error creating plant', 'error');
      throw e;
    }
  }, [showToast]);

  const updatePlant = useCallback(async (id: number, name: string) => {
    try {
      const plant = await ApiService.updateHierarchyPlant(id, name);
      setPlants(prev => prev.map(p => p.id === plant.id ? plant : p));
      showToast('Plant updated.', 'success');
      return plant;
    } catch (e: any) {
      showToast(e.message || 'Error updating plant', 'error');
      throw e;
    }
  }, [showToast]);

  const deletePlant = useCallback(async (id: number) => {
    try {
      await ApiService.deleteHierarchyPlant(id);
      setPlants(prev => prev.filter(p => p.id !== id));
      showToast('Plant deleted.', 'success');
    } catch (e: any) {
      showToast(e.message || 'Error deleting plant', 'error');
      throw e;
    }
  }, [showToast]);

  const createClient = useCallback(async (plantId: number, name: string) => {
    try {
      const client = await ApiService.createHierarchyClient(plantId, name);
      setClients(prev => [...prev, client]);
      showToast(`Client "${name}" created.`, 'success');
      return client;
    } catch (e: any) {
      showToast(e.message || 'Error creating client', 'error');
      throw e;
    }
  }, [showToast]);

  const updateClient = useCallback(async (id: number, name: string) => {
    try {
      const client = await ApiService.updateHierarchyClient(id, name);
      setClients(prev => prev.map(c => c.id === client.id ? client : c));
      showToast('Client updated.', 'success');
      return client;
    } catch (e: any) {
      showToast(e.message || 'Error updating client', 'error');
      throw e;
    }
  }, [showToast]);

  const deleteClient = useCallback(async (id: number) => {
    try {
      await ApiService.deleteHierarchyClient(id);
      setClients(prev => prev.filter(c => c.id !== id));
      showToast('Client deleted.', 'success');
    } catch (e: any) {
      showToast(e.message || 'Error deleting client', 'error');
      throw e;
    }
  }, [showToast]);

  const createArea = useCallback(async (clientId: number, name: string, databaseName: string) => {
    try {
      const area = await ApiService.createHierarchyArea(clientId, name, databaseName);
      setAreas(prev => [...prev, area]);
      showToast(`Area "${name}" created.`, 'success');
      return area;
    } catch (e: any) {
      showToast(e.message || 'Error creating area', 'error');
      throw e;
    }
  }, [showToast]);

  const updateArea = useCallback(async (id: number, name: string, databaseName: string) => {
    try {
      const area = await ApiService.updateHierarchyArea(id, name, databaseName);
      setAreas(prev => prev.map(a => a.id === area.id ? area : a));
      showToast('Area updated.', 'success');
      return area;
    } catch (e: any) {
      showToast(e.message || 'Error updating area', 'error');
      throw e;
    }
  }, [showToast]);

  const deleteArea = useCallback(async (id: number) => {
    try {
      await ApiService.deleteHierarchyArea(id);
      setAreas(prev => prev.filter(a => a.id !== id));
      showToast('Area deleted.', 'success');
    } catch (e: any) {
      showToast(e.message || 'Error deleting area', 'error');
      throw e;
    }
  }, [showToast]);

  return {
    plants,
    clients,
    areas,
    loading,
    loadPlants,
    loadClients,
    loadAreas,
    createPlant,
    updatePlant,
    deletePlant,
    createClient,
    updateClient,
    deleteClient,
    createArea,
    updateArea,
    deleteArea,
  };
}
