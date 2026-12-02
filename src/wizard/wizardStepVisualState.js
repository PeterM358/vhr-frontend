// Shared step-dot visual rules for WizardChrome.
// Partner onboarding (backend step_states): required stays red until DB-complete.
// Local memory wizards (request service, etc.): completedStepIds can green required steps.

const KNOWN_STATES = new Set([
  'completed',
  'started',
  'required_incomplete',
  'recommended_incomplete',
  'optional_untouched',
  'current',
  'current_completed',
]);

function hasBackendProgress(stepStatesById, stepCompleteById) {
  if (stepStatesById && Object.keys(stepStatesById).length > 0) return true;
  if (stepCompleteById && Object.keys(stepCompleteById).length > 0) return true;
  return false;
}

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
  const locallyCompleted =
    Array.isArray(completedStepIds) && completedStepIds.includes(step.id);
  const backendDriven = hasBackendProgress(stepStatesById, stepCompleteById);

  if (isCurrent) {
    return backendComplete ? 'current_completed' : 'current';
  }

  if (backendComplete) return 'completed';

  if (!isOptional) {
    // Memory wizards: Continue marks the step in completedStepIds → green.
    if (!backendDriven && locallyCompleted) return 'completed';
    // Partner onboarding: required + not complete in DB → always red.
    return 'required_incomplete';
  }

  if (backendState === 'recommended_incomplete') return 'recommended_incomplete';
  if (backendState === 'started') return 'started';
  if (locallyCompleted) return 'completed';
  return 'optional_untouched';
}

export { KNOWN_STATES };
