import { AiServiceError } from '../../../extraction/ai-client';
import type { ProviderStatus } from '../../../extraction/provider-status.service';
import type {
  ProviderStatusService,
  QuestionModel,
} from '../../../extraction/provider-status.service';
import type { ModelInterpreter } from './model-interpreter';
import {
  InterpreterService,
  MODEL_UNAVAILABLE_NOTICE,
} from './interpreter.service';
import type { Reading } from './types';

const INPUT = {
  message: 'What is the status of my files?',
  history: [],
  entities: [],
};
const FROM_MODEL: Reading = {
  kind: 'intent',
  intent: { name: 'show_help', params: {} },
};

function build(mode: ProviderStatus, read: jest.Mock) {
  const model = mode === 'LIVE' ? 'bedrock' : null;
  return withModel(model, read);
}

function withModel(model: QuestionModel, read: jest.Mock) {
  const status = { questionModel: () => Promise.resolve(model) };
  return new InterpreterService(
    status as unknown as ProviderStatusService,
    { read } as unknown as ModelInterpreter,
  );
}

describe('InterpreterService', () => {
  it.each<ProviderStatus>(['LOCAL', 'DEMO', 'UNKNOWN'])(
    'reads with the rules and never calls the model in %s mode',
    async (mode) => {
      const read = jest.fn();
      const result = await build(mode, read).interpret(INPUT);
      expect(read).not.toHaveBeenCalled();
      expect(result.interpreter).toEqual({ kind: 'rules', notice: null });
      expect(result.reading).toMatchObject({
        kind: 'intent',
        intent: { name: 'show_upload_status' },
      });
    },
  );

  it('reports how questions are read for each mode', async () => {
    const read = jest.fn();
    expect(await build('LIVE', read).kind()).toBe('bedrock');
    for (const mode of ['LOCAL', 'DEMO', 'UNKNOWN'] as const) {
      expect(await build(mode, read).kind()).toBe('rules');
    }
    expect(read).not.toHaveBeenCalled();
  });

  it('uses the model in LIVE mode', async () => {
    const read = jest.fn().mockResolvedValue(FROM_MODEL);
    const result = await build('LIVE', read).interpret(INPUT);
    expect(read).toHaveBeenCalledWith(INPUT);
    expect(result).toEqual({
      reading: FROM_MODEL,
      interpreter: { kind: 'bedrock', notice: null },
    });
  });

  it('falls back to the rules, and says so, when the model cannot be used', async () => {
    const read = jest
      .fn()
      .mockRejectedValue(
        new AiServiceError('AI_SERVICE_UNAVAILABLE', 'x', true),
      );
    const result = await build('LIVE', read).interpret(INPUT);
    expect(result.interpreter).toEqual({
      kind: 'rules',
      notice: MODEL_UNAVAILABLE_NOTICE,
    });
    expect(result.reading).toMatchObject({ kind: 'intent' });
  });

  it('uses Groq when the AI service says Groq reads questions', async () => {
    const read = jest.fn().mockResolvedValue(FROM_MODEL);
    const service = withModel('groq', read);
    expect(await service.kind()).toBe('groq');
    expect((await service.interpret(INPUT)).interpreter).toEqual({
      kind: 'groq',
      notice: null,
    });
  });

  it('does not hide a bug behind the fallback', async () => {
    const read = jest.fn().mockRejectedValue(new TypeError('boom'));
    await expect(build('LIVE', read).interpret(INPUT)).rejects.toThrow('boom');
  });
});
