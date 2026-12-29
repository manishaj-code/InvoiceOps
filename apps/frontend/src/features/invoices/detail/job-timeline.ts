/** The pipeline stages of one job (docs/05), derived only from its stored state. */
import { JOB_STAGE_VALUES, type JobStage } from '@/types/enums';
import type { InvoiceJob } from '@/types/invoices';

export type StepState = 'done' | 'active' | 'waiting' | 'failed' | 'upcoming';

export interface Step {
  stage: JobStage;
  label: string;
  state: StepState;
}

const LABELS: Record<JobStage, string> = {
  STAGE_S3: 'Stage document',
  START_TEXTRACT: 'Start text extraction',
  POLL_TEXTRACT: 'Extract text',
  NORMALIZE: 'Normalize fields',
  PERSIST: 'Save results',
  CLEANUP: 'Clean up',
};

function currentState(job: InvoiceJob): StepState {
  if (job.status === 'FAILED' || job.status === 'DEAD') return 'failed';
  return job.status === 'RUNNING' ? 'active' : 'waiting';
}

export function jobSteps(job: InvoiceJob): Step[] {
  const current = JOB_STAGE_VALUES.indexOf(job.stage);
  return JOB_STAGE_VALUES.map((stage, index) => ({
    stage,
    label: LABELS[stage],
    state:
      job.status === 'SUCCEEDED' || index < current
        ? 'done'
        : index === current
          ? currentState(job)
          : 'upcoming',
  }));
}

/** The label of the stage this job is at (or stopped at). */
export const stageLabel = (job: InvoiceJob): string => LABELS[job.stage];
