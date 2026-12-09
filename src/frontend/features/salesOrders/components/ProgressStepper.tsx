import { formatDate } from '../../../lib/format';
import { DESIGN_TOKENS } from '../../../lib/designTokens';
import type { ProgressStep } from '../../../types/api';

export function ProgressStepper({ steps }: { steps: ProgressStep[] }) {
  return (
    <div className="stepper">
      {steps.map((step, index) => {
        const stepColor = DESIGN_TOKENS.progressStepColors[index] ?? '#00A497';
        const skipped = Boolean(step.skipped);
        return (
          <div key={step.key} className={step.completed && !skipped ? 'step completed' : 'step'}>
            <div
              className="step-dot"
              style={
                skipped
                  ? {
                      backgroundColor: '#cbd5e1',
                      color: '#475569',
                      boxShadow: '0 0 0 1px #cbd5e1',
                    }
                  : step.completed
                    ? {
                        backgroundColor: stepColor,
                        boxShadow: `0 0 0 1px ${stepColor}`,
                      }
                    : undefined
              }
            >
              {skipped ? '—' : step.completed ? '✓' : index + 1}
            </div>
            <div
              className="step-label"
              style={
                skipped
                  ? { color: '#64748b' }
                  : step.completed
                    ? { color: stepColor }
                    : undefined
              }
            >
              {step.label}
            </div>
            <div className="step-date">
              {skipped ? '対象外' : step.completedAt ? formatDate(step.completedAt) : '—'}
            </div>
          </div>
        );
      })}
    </div>
  );
}
