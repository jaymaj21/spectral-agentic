'use strict';

// The stale page is deliberately a small, separate surface. No old review
// data, actions, paths, output authority, external resources or generic RPC.
// Only explicitly selected local reviews receive a one-operation capability;
// programmatic captured-preview panels remain inert.
const {randomBytes}=require('node:crypto');
const {captureReviewRestart,exact}=require('./vscodeReviewInputs');

function createStaleReviewRestart({vscode,input,sides,labels,mode,provenance,isLive,isBusy,open,retire}){
    if(!['explicit','paired'].includes(provenance))return null;
    if(!['Diff','Merge'].includes(mode))throw Error('Unknown local review mode.');
    const challenge=randomBytes(24).toString('hex'),nonce=randomBytes(24).toString('hex');
    let running=false,retired=false;
    const page=()=>{
        const request=JSON.stringify({type:'restartStaleReview',challenge});
        // Only fixed mode values and a host-generated hex challenge enter
        // the static page, and only the one inline nonce script can run.
        return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-'+nonce+'\'; base-uri \'none\'; form-action \'none\'"></head><body>'+
            '<h1>'+mode+' review is stale</h1><p>A selected input changed, became unavailable, or has unsaved edits. Save or review the originals first. Old review actions are disabled. Any previously exported files remain untouched.</p>'+
            '<button id="restart" type="button">Start fresh review of these files</button><p>A native confirmation will show the exact new saved files. No previous choices or approvals carry over.</p>'+
            '<script nonce="'+nonce+'">const request='+request+';const host=acquireVsCodeApi();document.getElementById("restart").addEventListener("click",()=>host.postMessage(request));</script></body></html>';
    };
    async function handle(message){
        if(!exact(message,['type','challenge'])||message.type!=='restartStaleReview'||message.challenge!==challenge||
            retired||running||!isLive()||isBusy())return;
        running=true;
        try{
            const prepared=await captureReviewRestart(vscode,input,sides,labels,mode,provenance,()=>!retired&&isLive());
            if(!prepared||!isLive()||retired)return;
            // Constructor still rechecks the exact capture before showing it.
            // New session, no old choices or approval data: only names, fresh
            // snapshots and the original selection mode cross the boundary.
            const panel=open(prepared.files,prepared.input,provenance);
            if(!panel)return;
            retired=true;
            retire();
        }catch(e){
            if(!retired&&isLive())void vscode.window.showWarningMessage('Spectral '+mode+': Fresh review could not be opened. '+(e?.message??'Review the saved originals and try again.'));
        }finally{running=false;}
    }
    return {page,handle};
}
module.exports={createStaleReviewRestart};
