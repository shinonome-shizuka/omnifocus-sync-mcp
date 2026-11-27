/** HITL is a concrete human request, never a completion acknowledgement. */
export interface HumanAction {kind:'decision'|'material'|'review';request:string}
export function validateHumanAction(a:any) {
 if(['done','needs_human'].includes(a.event)) {
  if(!['decision','material','review'].includes(a.humanAction?.kind)||typeof a.humanAction.request!=='string'||!a.humanAction.request.trim())throw Error('HITL requires humanAction {kind: decision|material|review, request}; use notify for completion only');
  if(a.event==='done'&&a.humanAction.kind!=='review')throw Error('done requires actual review; use needs_human for decisions or missing materials');
 } else if(a.humanAction!==undefined)throw Error('humanAction only applies to done/needs_human');
}
