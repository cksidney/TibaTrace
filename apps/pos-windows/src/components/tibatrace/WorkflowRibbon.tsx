import type { CSSProperties } from 'react';
import { nextAction, stageMarker, statusPalette, STAGE_STATUS } from '@dawatrace/shared/design-system/index.js';
import type { StageView } from '@dawatrace/shared/design-system/index.js';

export { stageMarker } from '@dawatrace/shared/design-system/index.js';

export function WorkflowRibbon({ stages, activeStage, onSelect }: {
  readonly stages: readonly StageView[];
  readonly activeStage?: string | undefined;
  readonly onSelect?: ((stageId: string) => void) | undefined;
}) {
  const complete = stages.filter(stage => stage.state === 'COMPLETE').length;
  const next = nextAction(stages);
  const allComplete = stages.length > 0 && complete === stages.length;
  const stagesList = () => stages.map(stage => {
    const palette = statusPalette[STAGE_STATUS[stage.state]];
    const active = activeStage === stage.id;
    return (
      <button
        key={stage.id}
        type="button"
        disabled={!stage.navigable || !onSelect}
        aria-current={active ? 'step' : undefined}
        aria-label={`Step ${stage.step}, ${stage.label}, ${stage.state.toLowerCase().replaceAll('_', ' ')}${stage.blockedReason ? `. ${stage.blockedReason}` : ''}`}
        title={stage.blockedReason || undefined}
        data-state={stage.state}
        style={{ '--stage-ink': palette.foreground, '--stage-border': palette.border, '--stage-bg': palette.surface,
          '--stage-accent': palette.accent } as CSSProperties}
        onClick={() => onSelect?.(stage.id)}
      >
        <span className="pos-stage-marker" aria-hidden="true">{stageMarker(stage.state, stage.step)}</span>
        <span>{stage.label}</span>
      </button>
    );
  });
  return (
    <nav className="pos-workflow" aria-label="Dispensing workflow">
      <div className="pos-workflow-heading">
        <div><strong>{allComplete ? 'Dispensing complete' : next ? next.label : 'Dispensing progress'}</strong>
          {next?.blockedReason && <span className="pos-workflow-reason">{next.blockedReason}</span>}
        </div>
        <span className="pos-workflow-count">{complete} of {stages.length} complete</span>
      </div>
      <div className="pos-stage-grid pos-stage-wide">{stagesList()}</div>
      <details className="pos-stage-details">
        <summary>
          <span className="pos-stage-segments" aria-hidden="true">
            {stages.map(stage => <span key={stage.id} style={{ background: statusPalette[STAGE_STATUS[stage.state]].accent }} data-state={stage.state} />)}
          </span>
          <span>All steps</span>
        </summary>
        <div className="pos-stage-grid">{stagesList()}</div>
      </details>
    </nav>
  );
}
