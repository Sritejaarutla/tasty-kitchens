import { expect, test } from 'vitest';
import { pointAt } from './Route.jsx';

test('the rider starts at the kitchen, ends at the door and never leaves the road', () => {
  expect(pointAt(0)).toEqual([70, 210]);
  expect(pointAt(1)).toEqual([530, 90]);
  expect(pointAt(7)).toEqual([530, 90]);
  for (let s = 0; s <= 1; s += 0.01) {
    const [x, y] = pointAt(s);
    expect([70, 210, 390, 530].includes(Math.round(x)) || [70, 130, 170].includes(Math.round(y))).toBe(true);
  }
});
