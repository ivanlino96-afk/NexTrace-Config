import { useState, useCallback } from 'react';
import { AreaFlowNode, AreaFlowEdge, AreaFlowNodeResponse } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from '../components/Toast';

interface UseAreaFlowViewModelProps {
  showToast: (message: string, type: ToastType) => void;
}

function toNode(r: AreaFlowNodeResponse): AreaFlowNode {
  return {
    id: r.id,
    type: r.type,
    position: r.position,
    data: {
      ...r.data,
      workflowProjectId: r.workflow_project_id ?? undefined,
      workflowProjectName: r.workflow_project_name,
    },
  };
}

export function useAreaFlowViewModel({ showToast }: UseAreaFlowViewModelProps) {
  const [clientId, setClientId] = useState<number | null>(null);
  const [nodes, setNodes] = useState<AreaFlowNode[]>([]);
  const [edges, setEdges] = useState<AreaFlowEdge[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadAreaFlow = useCallback(async (id: number) => {
    setClientId(id);
    setLoading(true);
    try {
      const data = await ApiService.getAreaFlow(id);
      setNodes(data.nodes.map(toNode));
      setEdges(data.edges);
    } catch (e: any) {
      showToast(e.message || 'Error loading area flow', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const saveAreaFlow = useCallback(async (newNodes: AreaFlowNode[], newEdges: AreaFlowEdge[]) => {
    if (clientId == null) return;
    setSaving(true);
    try {
      const updated = await ApiService.updateAreaFlow(clientId, { nodes: newNodes, edges: newEdges });
      setNodes(updated.nodes.map(toNode));
      setEdges(updated.edges);
    } catch (e: any) {
      showToast(e.message || 'Error saving area flow', 'error');
    } finally {
      setSaving(false);
    }
  }, [clientId, showToast]);

  const clear = useCallback(() => {
    setClientId(null);
    setNodes([]);
    setEdges([]);
  }, []);

  return {
    clientId,
    nodes,
    edges,
    loading,
    saving,
    loadAreaFlow,
    saveAreaFlow,
    clear,
  };
}
