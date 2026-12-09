import{describe,it,expect}from'vitest';import{parseCsv}from'../../src/server/service/payment-import.service.js';
describe('parseCsv',()=>{it('quotes, commas and newlines',()=>expect(parseCsv('Name,Note\n"A, B","line1\nline2"')).toEqual([['Name','Note'],['A, B','line1\nline2']]));it('BOM',()=>expect(parseCsv('\uFEFFDate,Amount\n2026-12-01,100')).toHaveLength(2));});
