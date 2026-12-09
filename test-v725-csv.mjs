import assert from 'node:assert/strict';
import {csvCell} from './public/csv-safe.js';

const cases = [
  ['Normal text', '"Normal text"'],
  [42, '"42"'],
  ['', '""'],
  [null, '""'],
  ['Dark Magician', '"Dark Magician"'],
  ['=1+1', "\"'=1+1\""],
  ['+123', "\"'+123\""],
  ['-123', "\"'-123\""],
  ['@example', "\"'@example\""],
  ['  =1+1', "\"'  =1+1\""],
  ['\tExample', "\"'\tExample\""],
  ['\rExample', "\"'\rExample\""],
  ['\nExample', "\"'\nExample\""],
  ['\uFEFF=1+1', "\"'\uFEFF=1+1\""],
  ['＝1+1', "\"'＝1+1\""],
  ['Card;Name', '"Card;Name"'],
  ['Card,Name', '"Card,Name"'],
  ['Card "Name"', '"Card ""Name"""'],
  ['Line 1\nLine 2', '"Line 1\nLine 2"']
];

for (let i = 0; i < cases.length; i++) {
  const [input, expected] = cases[i];

  assert.equal(csvCell(input), expected);

  console.log('PASS - CSV case', i + 1);
}

console.log(
  '\n' + cases.length + '/' + cases.length +
  ' CSV SECURITY TESTS PASSED'
);
