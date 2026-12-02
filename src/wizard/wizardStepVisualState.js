// Shared step-dot visual rules for WizardChrome.
// Required steps: red until backend profile_completion marks them completed
// (fields actually saved / not-null). Jumping ahead never invents green.

const KNOWN_STATES = new Set([
  'completed',
  'started',
  'required_incomplete',
  'recommended_incomplete',
  'optional_untouched',
  'current',
  'current_completed',
]);

/**
 * @param {object} step
 * @param {number} index
 * @param {number} currentIndex
 * @param {string[]} completedStepIds
 * @param {Record<string, string>} stepStatesById
 * @param {Record<string, boolean>} [stepCompleteById] — backend `complete` flags
 */
export function resolveStepVisualState(
  step,
  index,
  currentIndex,
  completedStepIds,
  stepStatesById,
  stepCompleteById = {},
) {
  const fromBackend = stepStatesById?.[step.id];
  const backendState =
    fromBackend && KNOWN_STATES.has(fromBackend) && fromBackend !== 'current'
      ? fromBackend
      : null;
  const backendComplete =
    backendState === 'completed' || stepCompleteById?.[step.id] === true;
  const isCurrent = index === currentIndex;
  const isOptional = Boolean(step?.optional);

  if (isCurrent) {
    return backendComplete ? 'current_completed' : 'current';
  }

  if (backendComplete) return 'completed';

  if (!isOptional) {
    // Required + not complete in DB → always red (including "started"/visited).
    return 'required_incomplete';
  }

  if (backendState === 'recommended_incomplete') return 'recommended_incomplete';
  if (backendState === 'started') return 'started';
  if (Array.isArray(completedStepIds) && completedStepIds.includes(step.id)) {
    return 'completed';
  }
  return 'optional_untouched';
}

export { KNOWN_STATES };
