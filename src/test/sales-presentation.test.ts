import {describe,it,expect} from 'vitest';
import {documentKind} from '@/components/command/sales-layouts';
import type {CommandRecord} from '@/lib/command-model';
const record=(title:string,details:CommandRecord['details']={}):CommandRecord=>({title,details} as CommandRecord);
describe('Existing document presentation',()=>{
 it('uses explicit quotation type even when the title mentions a proposal',()=>expect(documentKind(record('Proposal comparison',{document_type:'Quotation'}))).toBe('quotations'));
 it('recognizes existing proposal titles without changing the record',()=>{const r=record('Corporate supply proposal');expect(documentKind(r)).toBe('proposals');expect(r.details).toEqual({});});
 it('keeps ordinary quotations in the quotation view',()=>expect(documentKind(record('Packaging quotation'))).toBe('quotations'));
});