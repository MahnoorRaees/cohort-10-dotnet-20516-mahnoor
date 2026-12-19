import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv';

describe('parseCsv', () => {
  it('reads plain rows with CRLF or LF line ends', () => {
    expect(parseCsv('a,b\r\n1,2\n3,4')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('reads quoted fields with commas, quotes and line breaks', () => {
    expect(parseCsv('Title,Description\r\n"Hello, world","Say ""hi""\nthen leave"\r\n')).toEqual([
      ['Title', 'Description'],
      ['Hello, world', 'Say "hi"\nthen leave'],
    ]);
  });

  it('ignores a byte order mark and empty lines, and keeps empty fields', () => {
    expect(parseCsv('\uFEFFa,b\r\n\r\n,x\r\n')).toEqual([
      ['a', 'b'],
      ['', 'x'],
    ]);
  });

  it('rejects a file that ends inside quotes', () => {
    expect(() => parseCsv('a\r\n"open')).toThrow('ends inside a quoted field');
  });
});
