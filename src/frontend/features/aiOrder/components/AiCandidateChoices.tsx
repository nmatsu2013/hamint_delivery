import type { PendingQuestion } from '../../../../shared/ai-order.types';

interface AiCandidateChoicesProps {
  question: PendingQuestion;
  disabled?: boolean;
  onSelect: (value: string) => void;
}

/** 同名顧客・類似商品などの候補選択。 */
export function AiCandidateChoices({ question, disabled, onSelect }: AiCandidateChoicesProps) {
  if (!question.choices?.length) {
    return null;
  }
  return (
    <div className="ai-candidates" role="group" aria-label={question.question}>
      <p className="ai-candidates-question">{question.question}</p>
      <div className="ai-candidates-list">
        {question.choices.map((choice) => (
          <button
            type="button"
            key={choice.value}
            className="ai-candidate-button"
            disabled={disabled}
            onClick={() => onSelect(choice.value)}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}
