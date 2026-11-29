import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, Loader2, Play, Tag } from 'lucide-react';
import type { WorkflowDto, WorkflowInputsResponse } from '@actiondeck/shared';
import { apiRequest } from '@/lib/api';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';

interface DispatchModalProps {
  workflow: WorkflowDto | null;
  onClose: () => void;
}

export function DispatchModal({ workflow, onClose }: DispatchModalProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedRef, setSelectedRef] = React.useState('');
  const [formValues, setFormValues] = React.useState<Record<string, string | boolean>>({});

  React.useEffect(() => {
    if (workflow) {
      setSelectedRef(workflow.defaultBranch || 'main');
      setFormValues({});
    }
  }, [workflow]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['workflow-inputs', workflow?.id, selectedRef],
    queryFn: () =>
      apiRequest<WorkflowInputsResponse>(
        `/api/workflows/${workflow!.id}/inputs?ref=${encodeURIComponent(selectedRef)}`
      ),
    enabled: Boolean(workflow && selectedRef),
  });

  React.useEffect(() => {
    if (!data) {
      return;
    }
    const defaults: Record<string, string | boolean> = {};
    for (const inp of data.inputs) {
      if (inp.type === 'boolean') {
        defaults[inp.name] = Boolean(inp.defaultValue);
      } else if (inp.defaultValue !== undefined) {
        defaults[inp.name] = String(inp.defaultValue);
      } else if (inp.type === 'choice' && inp.options && inp.options.length > 0) {
        defaults[inp.name] = inp.options[0];
      } else if (inp.type === 'environment' && data.environments.length > 0) {
        defaults[inp.name] = data.environments[0];
      } else {
        defaults[inp.name] = '';
      }
    }
    setFormValues(defaults);
  }, [data]);

  const dispatchMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ ok: boolean; message: string }>(
        `/api/workflows/${workflow!.id}/dispatch`,
        {
          method: 'POST',
          body: JSON.stringify({
            ref: selectedRef,
            inputs: formValues,
          }),
        }
      ),
    onSuccess: (res) => {
      toast({
        variant: 'success',
        title: 'Workflow dispatched',
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ['runs'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      onClose();
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Failed to trigger workflow',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workflow || !data?.supportsDispatch) {
      return;
    }

    for (const inp of data.inputs) {
      if (inp.required && inp.type !== 'boolean') {
        const val = String(formValues[inp.name] ?? '').trim();
        if (!val) {
          toast({
            variant: 'error',
            title: 'Missing required input',
            description: `Please provide a value for "${inp.name}".`,
          });
          return;
        }
      }
    }

    dispatchMutation.mutate();
  };

  return (
    <Dialog open={Boolean(workflow)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Play className="h-4 w-4 text-[#05d7a0] fill-current" />
            <span>Run Workflow</span>
          </DialogTitle>
          <DialogDescription>
            {workflow ? (
              <span>
                <span className="text-zinc-200 font-medium">{workflow.name}</span> in{' '}
                <span className="font-mono text-zinc-300">{workflow.repoFullName}</span>
              </span>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Branch / Tag selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-zinc-400" />
              Use workflow from (Branch / Tag)
            </label>
            <Select value={selectedRef} onValueChange={setSelectedRef}>
              <SelectTrigger>
                <SelectValue placeholder="Select branch or tag" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Branches</SelectLabel>
                  {(data?.refs.branches ?? [workflow?.defaultBranch || 'main']).map((branch) => (
                    <SelectItem key={`b-${branch}`} value={branch}>
                      <span className="flex items-center gap-2 font-mono text-xs">
                        <GitBranch className="h-3 w-3 text-zinc-500" />
                        {branch}
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
                {data && data.refs.tags.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Tags</SelectLabel>
                    {data.refs.tags.map((tag) => (
                      <SelectItem key={`t-${tag}`} value={tag}>
                        <span className="flex items-center gap-2 font-mono text-xs">
                          <Tag className="h-3 w-3 text-zinc-500" />
                          {tag}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Dynamic inputs */}
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#10b981]" />
              Parsing workflow YAML inputs...
            </div>
          ) : isError ? (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              {error instanceof Error ? error.message : 'Unable to fetch workflow definition.'}
            </div>
          ) : data && !data.supportsDispatch ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              The selected ref <span className="font-mono">{selectedRef}</span> does not define{' '}
              <code className="font-mono">on.workflow_dispatch</code> in{' '}
              <code className="font-mono">{workflow?.path}</code>.
            </div>
          ) : data && data.inputs.length === 0 ? (
            <div className="rounded-md border border-[#222226] bg-[#09090b] px-3.5 py-3 text-xs text-zinc-400">
              This workflow does not require any custom inputs. Click <strong className="text-zinc-200">Run Workflow</strong> to dispatch immediately.
            </div>
          ) : (
            <div className="space-y-3.5 pt-1">
              {data?.inputs.map((inp) => (
                <div key={inp.name} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`input-${inp.name}`}
                      className="text-xs font-medium text-zinc-200 font-mono"
                    >
                      {inp.name}
                      {inp.required && <span className="text-red-400 ml-1">*</span>}
                    </label>
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">
                      {inp.type}
                    </span>
                  </div>
                  {inp.description && (
                    <p className="text-[11px] text-zinc-400">{inp.description}</p>
                  )}

                  {inp.type === 'boolean' ? (
                    <div className="flex items-center gap-2.5 pt-0.5">
                      <Switch
                        id={`input-${inp.name}`}
                        checked={Boolean(formValues[inp.name])}
                        onCheckedChange={(checked) =>
                          setFormValues((prev) => ({ ...prev, [inp.name]: checked }))
                        }
                      />
                      <span className="text-xs text-zinc-400 font-mono">
                        {formValues[inp.name] ? 'true' : 'false'}
                      </span>
                    </div>
                  ) : inp.type === 'choice' && inp.options && inp.options.length > 0 ? (
                    <Select
                      value={String(formValues[inp.name] ?? inp.options[0])}
                      onValueChange={(val) =>
                        setFormValues((prev) => ({ ...prev, [inp.name]: val }))
                      }
                    >
                      <SelectTrigger id={`input-${inp.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {inp.options.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : inp.type === 'environment' && data.environments.length > 0 ? (
                    <Select
                      value={String(formValues[inp.name] ?? data.environments[0])}
                      onValueChange={(val) =>
                        setFormValues((prev) => ({ ...prev, [inp.name]: val }))
                      }
                    >
                      <SelectTrigger id={`input-${inp.name}`}>
                        <SelectValue placeholder="Select environment" />
                      </SelectTrigger>
                      <SelectContent>
                        {data.environments.map((envName) => (
                          <SelectItem key={envName} value={envName}>
                            {envName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={`input-${inp.name}`}
                      type={inp.type === 'number' ? 'number' : 'text'}
                      value={String(formValues[inp.name] ?? '')}
                      required={inp.required}
                      placeholder={
                        inp.defaultValue !== undefined
                          ? String(inp.defaultValue)
                          : `Enter ${inp.name}`
                      }
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [inp.name]: e.target.value }))
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isLoading || !data?.supportsDispatch || dispatchMutation.isPending}
            >
              {dispatchMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              Run Workflow
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
