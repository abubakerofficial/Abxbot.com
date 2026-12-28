import {
  createEmptyOtcSelfCorrectionState,
  type OtcSelfCorrectionState,
} from './otcSelfCorrect.ts';

let sharedState: OtcSelfCorrectionState = createEmptyOtcSelfCorrectionState();

export function getSharedOtcLearningState(): OtcSelfCorrectionState {
  return sharedState;
}

export function setSharedOtcLearningState(next: OtcSelfCorrectionState): void {
  sharedState = next;
}
