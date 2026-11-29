import yaml from 'js-yaml';
import type { WorkflowDispatchInput, WorkflowInputType } from '@actiondeck/shared';

export interface ParsedWorkflowDispatch {
  supportsDispatch: boolean;
  inputs: WorkflowDispatchInput[];
}

function normalizeInputType(rawType: unknown): WorkflowInputType {
  if (typeof rawType !== 'string') {
    return 'string';
  }
  const lower = rawType.toLowerCase();
  if (lower === 'choice' || lower === 'boolean' || lower === 'environment' || lower === 'number') {
    return lower;
  }
  return 'string';
}

export function parseWorkflowDispatchYaml(yamlContent: string): ParsedWorkflowDispatch {
  try {
    const parsed = yaml.load(yamlContent);
    if (!parsed || typeof parsed !== 'object') {
      return { supportsDispatch: false, inputs: [] };
    }

    const doc = parsed as Record<string, unknown>;
    const onSection = doc.on ?? doc['true'];

    if (!onSection) {
      return { supportsDispatch: false, inputs: [] };
    }

    if (typeof onSection === 'string') {
      return {
        supportsDispatch: onSection === 'workflow_dispatch',
        inputs: [],
      };
    }

    if (Array.isArray(onSection)) {
      const supports = onSection.some((item) => item === 'workflow_dispatch');
      return { supportsDispatch: supports, inputs: [] };
    }

    if (typeof onSection === 'object') {
      const triggerMap = onSection as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(triggerMap, 'workflow_dispatch')) {
        return { supportsDispatch: false, inputs: [] };
      }

      const dispatchConfig = triggerMap.workflow_dispatch;
      if (!dispatchConfig || typeof dispatchConfig !== 'object') {
        return { supportsDispatch: true, inputs: [] };
      }

      const rawInputs = (dispatchConfig as Record<string, unknown>).inputs;
      if (!rawInputs || typeof rawInputs !== 'object') {
        return { supportsDispatch: true, inputs: [] };
      }

      const inputs: WorkflowDispatchInput[] = [];
      for (const [name, rawSpec] of Object.entries(rawInputs as Record<string, unknown>)) {
        const spec = rawSpec && typeof rawSpec === 'object' ? (rawSpec as Record<string, unknown>) : {};
        const type = normalizeInputType(spec.type);
        const options = Array.isArray(spec.options)
          ? spec.options.map((opt) => String(opt))
          : undefined;

        let defaultValue: string | boolean | undefined;
        if (spec.default !== undefined && spec.default !== null) {
          if (type === 'boolean') {
            defaultValue =
              typeof spec.default === 'boolean'
                ? spec.default
                : String(spec.default).toLowerCase() === 'true';
          } else {
            defaultValue = String(spec.default);
          }
        }

        inputs.push({
          name,
          description: typeof spec.description === 'string' ? spec.description : '',
          required: Boolean(spec.required),
          type,
          defaultValue,
          options,
        });
      }

      return { supportsDispatch: true, inputs };
    }

    return { supportsDispatch: false, inputs: [] };
  } catch {
    return { supportsDispatch: false, inputs: [] };
  }
}
