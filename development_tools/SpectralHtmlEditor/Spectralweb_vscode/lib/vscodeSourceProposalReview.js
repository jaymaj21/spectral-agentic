'use strict';
// Read-only native host for the exact inert offline source proposal.
// File pickers are local user interactions; no webview message handler,
// write, apply, Save, listener, source authority or executable content.
const fs=require('node:fs'),path=require('node:path');
const {localPath}=require('./vscodeReviewInputs');
const {captureLocalProposal}=require('../spectral-source-insertion-preview.cjs');
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const physical=s=>s.dev+':'+s.ino;

function selectedFile(uri){
    const filename=localPath(uri),canon=fs.realpathSync(filename),s=fs.lstatSync(filename,{bigint:true});
    if(!s.isFile()||comparable(canon)!==comparable(filename)||/^[\\/]{2}/.test(canon))
        throw Error('Select distinct regular local files, not aliases or symlinks.');
    return {filename,canonical:comparable(canon),physical:physical(s)};
}
function matchesSelected(uri,selected){
    if(uri?.scheme!=='file')return false;
    try{
        const f=localPath(uri);
        if(selected.some(s=>s.canonical===comparable(f)))return true;
        const real=comparable(fs.realpathSync(f));
        if(selected.some(s=>s.canonical===real))return true;
        const id=physical(fs.statSync(f,{bigint:true}));
        return selected.some(s=>s.physical===id);
    }catch{return false;}
}
function guard(vscode,provider,uris){
    if(vscode.workspace.isTrusted!==true)throw Error('Trusted local workspace required.');
    const selected=uris.map(selectedFile);
    if(new Set(selected.map(s=>s.canonical)).size!==selected.length||
       new Set(selected.map(s=>s.physical)).size!==selected.length)
        throw Error('Select distinct local files, not aliases or hard links.');
    if((vscode.workspace.textDocuments??[]).some(d=>d.isDirty&&matchesSelected(d.uri,selected)))
        throw Error('A selected file has unsaved changes. Review/save it then rerun.');
    // Even a host-clean rich panel may have an unacknowledged DOM draft.
    // Refuse all selected files with a live rich panel or custom editor tab.
    for(const k of provider.panelsByDocument.keys()){
        let uri;try{uri=vscode.Uri.parse(k);}catch{continue;}
        if(matchesSelected(uri,selected))throw Error('A selected file has an open rich editor. Review/save and close it before proposing source edits.');
    }
    for(const g of vscode.window.tabGroups?.all??[]){
        for(const t of g.tabs??[]){
            if(t.input?.viewType==='spectralweb.richEditor'&&matchesSelected(t.input.uri,selected))
                throw Error('A selected file has an open rich editor tab. Review/save and close it first.');
        }
    }
    return selected;
}
const MODES=[
    {label:'Exact raw projection (recommended)',description:'EOL-only normalization; refuse ambiguous positions',value:'exact'},
    {label:'Legacy normalized projection',description:'Only independently verified unique origins; not exact raw authority',value:'legacy'}
];
const EOLS=[
    {label:'Verbatim insertions only',description:'Refuse document-EOL items without an explicit EOL',value:null},
    {label:'Document EOL: LF',value:'lf'},{label:'Document EOL: CRLF',value:'crlf'},{label:'Document EOL: CR',value:'cr'}
];
async function pick(vscode,label,filters){
    const r=await vscode.window.showOpenDialog({canSelectFiles:true,canSelectFolders:false,canSelectMany:false,openLabel:label,...(filters?{filters}:{})});
    if(r===undefined||r.length===0)return null;
    if(!Array.isArray(r)||r.length!==1)throw Error('Select exactly one local file.');
    selectedFile(r[0]);return r[0];
}
// Shared native input selection. A later picker must not silently replace
// an earlier selected physical file or permit a draft/trust change.
async function selectProposalInputs(vscode,provider){
    const uris=[];let before=[];
    const recheck=()=>{
        const now=guard(vscode,provider,uris);
        if(now.some((v,i)=>v.physical!==before[i]?.physical||v.canonical!==before[i]?.canonical))
            throw Error('A selected file identity changed. Rerun with fresh originals.');
        return now;
    };
    recheck();
    async function next(label,filters){
        const uri=await pick(vscode,label,filters);if(!uri)return false;
        recheck();uris.push(uri);const now=guard(vscode,provider,uris);
        if(before.some((v,i)=>v.physical!==now[i].physical||v.canonical!==now[i].canonical))
            throw Error('A selected file identity changed. Rerun with fresh originals.');
        before=now;return true;
    }
    if(!await next('Select saved source'))return null;
    if(!await next('Select saved Spectral companion',{HTML:['html','htm']}))return null;
    if(!await next('Select insertion-items JSON',{JSON:['json']}))return null;
    const mode=await vscode.window.showQuickPick(MODES,{title:'Source insertion proof mode',placeHolder:'Choose exact raw projection or explicitly allow legacy normalized origins'});
    if(mode===undefined)return null;
    if(!MODES.some(x=>x.value===mode.value))throw Error('Invalid proposal mode.');
    recheck();
    const eol=await vscode.window.showQuickPick(EOLS,{title:'Document EOL for insertion items',placeHolder:'Choose explicit document EOL or verbatim-only'});
    if(eol===undefined)return null;
    if(!EOLS.some(x=>x.value===eol.value))throw Error('Invalid document EOL choice.');
    recheck();
    return {uris,before,legacy:mode.value==='legacy',documentEol:eol.value??undefined,recheck};
}
async function openSourceProposalReview(vscode,provider,{readiness=false,impact=false}={}){
    let panel;
    try{
        if(readiness&&impact)throw Error('Choose one review mode.');
        const selected=await selectProposalInputs(vscode,provider);if(!selected)return;
        const {uris,before,legacy,documentEol}=selected;
        let cap=captureLocalProposal({'--source':before[0].filename,'--companion':before[1].filename,'--items':before[2].filename,
            '--legacy':legacy,'--document-eol':documentEol,'--page':!impact,'--impact-page':impact});
        const recheck=()=>{
            selected.recheck();
            cap.verify();
        };
        recheck();
        if(readiness){
            // Explicit local command: load the already selected source into a
            // native TextDocument only; never show another editor or edit/save.
            const doc=await vscode.workspace.openTextDocument(uris[0]);
            recheck();
            cap=cap.withNativeReadiness(vscode,doc);
            recheck();
        }
        panel=vscode.window.createWebviewPanel(impact?'spectralweb.literalAnnotationImpact':readiness?'spectralweb.nativeSourceReadiness':'spectralweb.sourceProposalReview',impact?'Spectral · Explanation Impact':readiness?'Spectral · Native Source Readiness':'Spectral · Source Insertion Proposal',vscode.ViewColumn.Beside,
            {enableScripts:false,enableCommandUris:false,localResourceRoots:[],retainContextWhenHidden:false});
        recheck(); // No preview published if panel creation changes trust/files/draft state.
        panel.webview.html=cap.output;
        return panel;
    }catch(error){
        panel?.dispose();
        // Fixed local diagnostic categories, never arbitrary selected paths or payloads.
        const code=error?.code;
        const known=['BAD_TARGET','UNMAPPABLE_TARGET','UNSUPPORTED_CONTENT','SOURCE_CONFLICT','UNSAFE_CONTENT','LIMIT','UNVERIFIED_COMPANION_ENVELOPE','COMPANION_ROUNDTRIP_FAILED','COMPANION_INVENTORY_CHANGED'];
        const message=known.includes(code)?'Proposal refused ('+code+').':
            /^(Trusted local workspace|Select |A selected file |A selected input changed|Invalid proposal mode|Invalid document EOL choice|Unable to verify distinct local UTF-8 files|Verified editor fragment missing|Source and companion projection|Inverse verification failed|Exact physical byte addition mismatch|Preview output exceeds local budget|Native source identity or clean document state not verified|Native source changed during readiness review|Native source\/companion evidence changed during planning)/.test(error?.message??'')?error.message:'Unable to verify the selected saved-file proposal.';
        vscode.window.showWarningMessage('Spectral: '+message+' No files written.');
    }
}
module.exports={guard,pick,openSourceProposalReview,selectProposalInputs};
