/** Names → HID usages (Keyboard page 0x07 and Consumer page 0x0C). Case-insensitive lookups. */

const KEYS: Record<string, number> = {};
/** One canonical name per key, in usage order of definition (for pickers). */
export const KEY_NAMES: string[] = [];
const add = (usage: number, ...names: string[]) => {
  KEY_NAMES.push(names[0]!);
  names.forEach((n) => (KEYS[n.toLowerCase()] = usage));
};

for (let i = 0; i < 26; i++) add(4 + i, String.fromCharCode(65 + i));
for (let i = 1; i <= 9; i++) add(29 + i, String(i), `Digit${i}`);
add(39, '0', 'Digit0');
add(40, 'Enter', 'Return');
add(41, 'Escape', 'Esc');
add(42, 'Backspace');
add(43, 'Tab');
add(44, 'Space');
add(45, 'Minus');
add(46, 'Equal', 'Plus');
add(47, 'BracketLeft', 'BracketOpen');
add(48, 'BracketRight', 'BracketClose');
add(49, 'Backslash');
add(51, 'Semicolon');
add(52, 'Quote', 'SingleQuote');
add(53, 'Grave', 'Tilde');
add(54, 'Comma');
add(55, 'Period', 'Dot');
add(56, 'Slash');
add(57, 'CapsLock', 'Caps');
for (let i = 1; i <= 12; i++) add(57 + i, `F${i}`);
add(70, 'PrintScreen', 'Print');
add(71, 'ScrollLock', 'Scroll');
add(72, 'Pause');
add(73, 'Insert');
add(74, 'Home');
add(75, 'PageUp');
add(76, 'Delete');
add(77, 'End');
add(78, 'PageDown');
add(79, 'Right', 'ArrowRight');
add(80, 'Left', 'ArrowLeft');
add(81, 'Down', 'ArrowDown');
add(82, 'Up', 'ArrowUp');
add(83, 'NumLock');
add(84, 'KpDivide', 'Pad_Divide');
add(85, 'KpMultiply', 'Pad_Multiply');
add(86, 'KpMinus', 'Pad_Minus');
add(87, 'KpPlus', 'Pad_Plus');
add(88, 'KpEnter', 'Pad_Enter');
for (let i = 1; i <= 9; i++) add(88 + i, `Kp${i}`, `Pad_${i}`);
add(98, 'Kp0', 'Pad_0');
add(99, 'KpDot', 'Pad_Dot');
add(101, 'Menu', 'App');
for (let i = 13; i <= 24; i++) add(91 + i, `F${i}`);
add(224, 'LCtrl', 'LeftCtrl', 'Ctrl');
add(225, 'LShift', 'LeftShift', 'Shift');
add(226, 'LAlt', 'LeftAlt', 'Alt');
add(227, 'LWin', 'LeftWin', 'Win', 'Meta');
add(228, 'RCtrl', 'RightCtrl');
add(229, 'RShift', 'RightShift');
add(230, 'RAlt', 'RightAlt', 'AltGr');
add(231, 'RWin', 'RightWin');

export const isModifier = (usage: number) => usage >= 0xe0 && usage <= 0xe7;

export function keyUsage(name: string): number | undefined {
  return KEYS[name.toLowerCase()];
}

export const MEDIA: Readonly<Record<string, number>> = {
  'volume-up': 0xe9,
  'volume-down': 0xea,
  mute: 0xe2,
  'play-pause': 0xcd,
  next: 0xb5,
  previous: 0xb6,
  stop: 0xb7,
  calculator: 0x192,
  mail: 0x18a,
  browser: 0x223,
  'my-computer': 0x194,
};
