/**
 * @jest-environment node
 */
import { resolveStepVisualState } from '../wizardStepVisualState';

const step = (id, optional = false) => ({ id, optional });

describe('resolveStepVisualState', () => {
  it('keeps earlier required steps red when jumping ahead', () => {
    const states = {
      business: 'required_incomplete',
      location: 'required_incomplete',
    };
    expect(resolveStepVisualState(step('business'), 0, 4, [], states)).toBe('required_incomplete');
    expect(resolveStepVisualState(step('location'), 1, 4, ['location'], states)).toBe(
      'required_incomplete',
    );
  });

  it('greens when backend complete flag is true', () => {
    expect(
      resolveStepVisualState(step('business'), 0, 2, [], { business: 'started' }, { business: true }),
    ).toBe('completed');
  });

  it('greens when backend state is completed', () => {
    expect(
      resolveStepVisualState(step('business'), 0, 2, [], { business: 'completed' }),
    ).toBe('completed');
  });

  it('keeps started-but-incomplete required steps red', () => {
    expect(
      resolveStepVisualState(step('location'), 1, 4, ['location'], { location: 'started' }),
    ).toBe('required_incomplete');
  });

  it('greens required steps from completedStepIds when there is no backend progress', () => {
    expect(
      resolveStepVisualState(step('vehicle'), 0, 4, ['vehicle', 'problem'], {}, {}),
    ).toBe('completed');
    expect(
      resolveStepVisualState(step('problem'), 1, 4, ['vehicle', 'problem'], {}, {}),
    ).toBe('completed');
  });
});
