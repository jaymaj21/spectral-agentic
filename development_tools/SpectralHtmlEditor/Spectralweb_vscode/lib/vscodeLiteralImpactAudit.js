'use strict';
// Explicit native saved-file capture and new-only audit publication.
// The static webview and SIP clients have no write authority here.
const {selectProposalInputs}=require('./vscodeSourceProposalReview');
const {captureLocalProposal}=require('../spectral-source-insertion-preview.cjs');
const {writeNewAudit}=require('./vscodeAnnotationAuditFiles');
const {MAX_REPORT_BYTES}=require('./annotationReviewAudit');
const {hash}=require('./vscodeReviewInputs');

async function saveLiteralImpactAudit(vscode,provider){
    let publishing=false;
    try{
        const selected=await selectProposalInputs(vscode,provider);
        if(!selected)return;
        const {before,legacy,documentEol}=selected;
        const cap=captureLocalProposal({'--source':before[0].filename,'--companion':before[1].filename,'--items':before[2].filename,
            '--legacy':legacy,'--document-eol':documentEol,'--impact-audit':true});
        const audit=JSON.parse(cap.output),json=cap.output+'\n';
        if(audit.format!=='spectral-literal-impact-audit-v1'||audit.status!=='verified-complete-read-only-impact-audit'||
            !Array.isArray(audit.records)||audit.recordCount!==audit.records.length||
            audit.recordCount!==audit.annotationContext?.summary?.annotations||
            hash(JSON.stringify(audit.binding))!==audit.bindingSha256)
            throw Error('Complete ordered impact evidence could not be verified.');
        if(Buffer.byteLength(json,'utf8')>MAX_REPORT_BYTES)throw Error('Complete audit exceeds byte limit.');
        const recheck=()=>{selected.recheck();cap.verify();};
        recheck();
        const countLabel=audit.recordCount+' record'+(audit.recordCount===1?'':'s');
        const output=await vscode.window.showSaveDialog({title:'Save complete explanation impact audit ('+countLabel+')',
            saveLabel:'Create new JSON audit',filters:{JSON:['json']}});
        if(output===undefined)return;
        recheck();
        publishing=true;
        const written=writeNewAudit(output,json,undefined,{verifyInputs:recheck,canonicalParent:true});
        publishing=false;
        const result={...written,recordCount:audit.recordCount};
        // Notification errors cannot turn a verified file into a failed write.
        try{vscode.window.showInformationMessage('Spectral: Created captured impact audit ('+countLabel+'): '+result.filename+' · SHA-256 '+result.sha256);}catch{}
        return result;
    }catch(error){
        const message=error?.message??'Unable to verify captured impact audit.';
        const safe=/^(Trusted local workspace|Select |A selected |Invalid proposal mode|Invalid document EOL choice|Unable to verify distinct local UTF-8 files|Verified editor fragment missing|Source and companion projection|Complete ordered impact evidence|Complete audit exceeds byte limit|Preview output exceeds local budget|Choose |Destination already exists|Audit parent|Audit was not verified)/.test(message);
        // The common writer reports the exact possible leftover path if creation
        // began; do not append a misleading blanket "no files written".
        vscode.window.showWarningMessage('Spectral: '+(safe?message:'Unable to verify or save the selected impact audit.')+
            (publishing&&message.startsWith('Audit was not verified')?'':' No verified new audit created.'));
    }
}
module.exports={saveLiteralImpactAudit};
