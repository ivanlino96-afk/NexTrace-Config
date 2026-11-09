import { useState, useCallback, useEffect } from 'react';
import { WorkflowProject, WorkflowNode, WorkflowEdge } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from '../components/Toast';

interface UseWorkflowViewModelProps {
  showToast: (message: string, type: ToastType) => void;
}

export function useWorkflowViewModel({ showToast }: UseWorkflowViewModelProps) {
  const [projects, setProjects] = useState<WorkflowProject[]>([]);
  const [selectedProject, setSelectedProject] = useState<WorkflowProject | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const data = await ApiService.getWorkflowProjects();
      setProjects(data);
    } catch (e: any) {
      showToast(e.message || 'Error loading workflow projects', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const createProject = useCallback(async (name: string, cellId: number, cellName: string, areaId?: number | null) => {
    try {
      const project = await ApiService.createWorkflowProject({ name, cell_id: cellId, cell_name: cellName, area_id: areaId ?? null });
      setProjects(prev => [...prev, project]);
      setSelectedProject(project);
      setShowCreateModal(false);
      showToast(`Workflow "${name}" created.`, 'success');
      return project;
    } catch (e: any) {
      showToast(e.message || 'Error creating workflow project', 'error');
      throw e;
    }
  }, [showToast]);

  const saveProject = useCallback(async (nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
    if (!selectedProject) return;
    setSaving(true);
    try {
      const updated = await ApiService.updateWorkflowProject(selectedProject.id, { nodes, edges });
      setProjects(prev => prev.map(p => p.id === updated.id ? updated : p));
      setSelectedProject(prev => prev?.id === updated.id ? updated : prev);
    } catch (e: any) {
      showToast(e.message || 'Error saving workflow', 'error');
    } finally {
      setSaving(false);
    }
  }, [selectedProject, showToast]);

  const toggleProjectTheme = useCallback(async () => {
    if (!selectedProject) return;
    const newTheme: 'light' | 'dark' = selectedProject.theme === 'dark' ? 'light' : 'dark';
    try {
      const updated = await ApiService.updateWorkflowProject(selectedProject.id, {
        nodes: selectedProject.nodes,
        edges: selectedProject.edges,
        theme: newTheme,
      });
      setProjects(prev => prev.map(p => p.id === updated.id ? updated : p));
      setSelectedProject(prev => prev?.id === updated.id ? updated : prev);
    } catch (e: any) {
      showToast(e.message || 'Error updating workflow theme', 'error');
    }
  }, [selectedProject, showToast]);

  const deleteProject = useCallback(async (id: string) => {
    try {
      await ApiService.deleteWorkflowProject(id);
      setProjects(prev => prev.filter(p => p.id !== id));
      if (selectedProject?.id === id) setSelectedProject(null);
      showToast('Workflow deleted.', 'success');
    } catch (e: any) {
      showToast(e.message || 'Error deleting workflow', 'error');
    }
  }, [selectedProject, showToast]);

  const selectProject = useCallback((project: WorkflowProject) => {
    setSelectedProject(project);
  }, []);

  const closeProject = useCallback(() => {
    setSelectedProject(null);
  }, []);

  return {
    projects,
    selectedProject,
    loading,
    saving,
    showCreateModal,
    setShowCreateModal,
    createProject,
    saveProject,
    toggleProjectTheme,
    deleteProject,
    selectProject,
    closeProject,
  };
}
