import { z } from 'zod';
import { MEDIA } from '../devices/hid-usage.js';

const keyName = z.string().min(1).describe('Nome de tecla HID, ex.: "F13", "LCtrl", "A"');

export const ActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('default') }).describe('Comportamento de fábrica'),
  z.object({ type: z.literal('disabled') }),
  z.object({ type: z.literal('key'), key: keyName, modifiers: z.array(keyName).optional() }),
  z.object({
    type: z.literal('mouse'),
    button: z.enum(['left', 'right', 'middle', 'back', 'forward']),
    double: z.boolean().optional(),
  }),
  z.object({ type: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
  z.object({ type: z.literal('media'), media: z.enum(Object.keys(MEDIA) as [string, ...string[]]) }),
  z.object({ type: z.literal('dpi'), fn: z.enum(['cycle-up', 'cycle-down', 'up', 'down', 'clutch']) }),
  z.object({ type: z.literal('macro'), macro: z.string().min(1) }),
]);
export type Action = z.infer<typeof ActionSchema>;

/** "LCtrl", "mouse:left", "wheel:up" */
const eventTarget = z.string().min(1);

export const MacroStepSchema = z.union([
  z.object({ down: eventTarget }).strict(),
  z.object({ up: eventTarget }).strict(),
  z.object({ tap: eventTarget }).strict(),
  z.object({ delay: z.number().int().min(0).max(65535) }).strict(),
]);
export type MacroStep = z.infer<typeof MacroStepSchema>;

export const MacroSchema = z.object({
  play: z.enum(['once', 'times', 'toggle', 'hold']).default('once'),
  repeat: z.number().int().min(1).max(255).default(1),
  defaultDelayMs: z.number().int().min(1).max(65535).default(30),
  steps: z.array(MacroStepSchema).min(1),
});
export type Macro = z.infer<typeof MacroSchema>;

export const RemapFileSchema = z
  .object({
    $schema: z.string().optional(),
    /** Also write to onboard memory (mouse profile mask). The keyboard always persists. */
    save: z.boolean().default(false),
    profile: z.number().int().min(1).max(16).default(1),
    /** Source button/key → action. Mouse: left,right,middle,back,forward,dpi. Keyboard: key names. */
    bindings: z.record(z.string(), ActionSchema).default({}),
    macros: z.record(z.string(), MacroSchema).default({}),
  })
  .strict();
export type RemapFile = z.infer<typeof RemapFileSchema>;

export function remapJsonSchema(): unknown {
  return z.toJSONSchema(RemapFileSchema, { io: 'input' });
}
