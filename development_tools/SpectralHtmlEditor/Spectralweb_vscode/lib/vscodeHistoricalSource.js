'use strict';
// Shared host-owned immutable historical source provider and Git capture.
const fs=require('node:fs'),path=require('node:path'),{Worker}=require('node:worker_threads');
const {localPath,hash}=require('./vscodeReviewInputs');
const {verifyHistoryCapture,literalPath}=require('./gitReviewObjects');
const SCHEME='spectral-history';
const safeLabel=s=>JSON.stringify(s).replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function readInWorker(args,{three=false,working=false,index=false,indexCheck=false}={}){
    if([three,working,index,indexCheck].some(x=>typeof x!=='boolean')||[three,working,index,indexCheck].filter(Boolean).length>1)return Promise.reject(Error('Choose one exact Git review mode.'));
    return new Promise((resolve,reject)=>{
        const worker=new Worker(path.join(__dirname,'gitReviewWorker.js'),{workerData:{args,three,working,index,indexCheck}});
        let settled=false;
        const finish=(error,value)=>{
            if(settled)return;settled=true;clearTimeout(timer);
            void worker.terminate().catch(()=>{});
            if(error)reject(error);else resolve(value);
        };
        const timer=setTimeout(()=>finish(Error('Historical Git read exceeded its time budget.')),30000);
        worker.once('message',m=>m?.ok===true?finish(null,m.value):finish(Error(m?.error??'Historical Git read failed.')));
        worker.once('error',()=>finish(Error('Historical Git worker failed.')));
        worker.once('exit',()=>finish(Error('Historical Git worker exited before returning evidence.')));
    });
}
function historyInput(capture,sides){
    return {options:Object.fromEntries(sides.flatMap(side=>[[side+'Source',capture.inputs[side].source],[side+'SourceHash',capture.inputs[side].sourceSha256]])),snapshots:sides.flatMap(side=>{
        const E=capture.evidence[side],I=capture.inputs[side];
        return [{filename:E.commit.slice(0,12)+':'+safeLabel(E.source.path),text:I.source,bytes:E.source.bytes,sha256:E.source.sha256},
            {filename:E.commit.slice(0,12)+':'+safeLabel(E.companion.path),text:I.html,bytes:E.companion.bytes,sha256:E.companion.sha256}];
    })};
}
async function readOnlyNavigation(vscode,entry,offset,check){
    if(!check())return;
    const doc=await vscode.workspace.openTextDocument(entry.uri);
    if(!check())return;
    if(doc.isDirty||doc.uri.toString()!==entry.uri.toString())throw Error('Unexpected historical document.');
    const text=doc.getText(),bom=entry.text.startsWith('\uFEFF')&&text===entry.text.slice(1)?1:0;
    if(text!==entry.text.slice(bom))throw Error('Virtual source display did not preserve captured text.');
    let selection=null;
    if(Number.isSafeInteger(offset)&&offset>=0&&offset<=entry.text.length){
        const at=Math.max(0,offset-bom);
        if(!(text.charCodeAt(at-1)>=0xd800&&text.charCodeAt(at-1)<=0xdbff&&text.charCodeAt(at)>=0xdc00&&text.charCodeAt(at)<=0xdfff)&&
            !(text[at-1]==='\r'&&text[at]==='\n')){
            const pos=doc.positionAt(at);if(doc.offsetAt(pos)===at)selection=new vscode.Range(pos,pos);
        }
    }
    if(!check())return;
    await vscode.window.showTextDocument(doc,{preview:false,preserveFocus:false,...(vscode.ViewColumn.One?{viewColumn:vscode.ViewColumn.One}:{}),...(selection?{selection}:{})});
    return offset===null?'Opened read-only committed source.':selection?'Opened exact read-only committed source location.':'Opened read-only committed source; exact cursor location unavailable.';
}
function createHistoricalSourceRegistry(vscode,context){
    const entries=new Map();let provider=null;
    function register(){
        if(provider)return;
        provider=vscode.workspace.registerTextDocumentContentProvider(SCHEME,{provideTextDocumentContent(uri){
            const e=entries.get(uri.toString());
            if(!e||vscode.workspace.isTrusted===false||hash(e.text)!==e.sha256)throw Error('Historical source snapshot is unavailable.');
            return e.text;
        }});
        context.subscriptions.push(provider,{dispose(){entries.clear();}});
    }
    function captureEntries(capture,sides,session){
        if(vscode.workspace.isTrusted===false||!verifyHistoryCapture(capture,sides))throw Error('Historical source evidence is unavailable.');
        register();
        const selected={};
        for(const side of sides){
            const e=capture.evidence[side],ext=path.posix.extname(e.source.path);
            const uri=vscode.Uri.from({scheme:SCHEME,path:'/'+session+'/'+side+'-'+e.commit.slice(0,12)+(/^[.][A-Za-z0-9_]{1,12}$/.test(ext)?ext:'.txt')});
            selected[side]={uri,text:capture.inputs[side].source,sha256:e.source.sha256};
        }
        for(const e of Object.values(selected))entries.set(e.uri.toString(),e);
        return {selected,release(){for(const e of Object.values(selected))entries.delete(e.uri.toString());}};
    }
    return {captureEntries};
}
function suggestWorkingPath(repo,activeUri){
    try{
        const active=localPath(activeUri),rel=path.relative(repo,active);
        if(!rel||path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep))return '';
        let suggestion=literalPath(rel.split(path.sep).join('/'));
        // A file like prog.java.html may be a companion; suggest its
        // regular sibling, but require the user to confirm both paths.
        if(suggestion.endsWith('.html')&&path.posix.extname(suggestion.slice(0,-5))){
            try{if(fs.lstatSync(active.slice(0,-5)).isFile())suggestion=suggestion.slice(0,-5);}catch{}
        }
        return suggestion;
    }catch{return '';}
}
async function pickHistoryArgs(vscode,{three=false,working=false,activeUri=null,mapped=false}={}){
    if(vscode.workspace.isTrusted===false)throw Error('Use a trusted local workspace for historical review.');
    if(working&&three)throw Error('Cannot combine working-copy and three-way Git review.');
    let defaultUri=null;
    if(working){
        activeUri=activeUri??vscode.window.activeTextEditor?.document?.uri;
        try{localPath(activeUri);const folder=vscode.workspace.getWorkspaceFolder?.(activeUri)?.uri;localPath(folder);defaultUri=folder;}catch{}
    }
    const picked=await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,title:'Select local Git repository root',openLabel:'Select repository',...(defaultUri?{defaultUri}:{})});
    if(!picked?.length)return;
    if(picked.length!==1)throw Error('Select exactly one local Git repository.');
    const repo=localPath(picked[0]),args={repo};
    for(const [key,prompt,value] of [
        ...(three?[['base','Explicit common ancestor: full object ID, HEAD or fully qualified local ref','']]:[]),
        ['left',working?'Committed baseline: full object ID, HEAD or fully qualified local ref':three?'Left branch revision: full object ID, HEAD or fully qualified local ref':'Earlier committed revision: full object ID, HEAD or fully qualified local ref',working?'HEAD':three?'':'refs/heads/main'],
        ...(!working?[['right',three?'Right branch revision: full object ID, HEAD or fully qualified local ref':'Later committed revision: full object ID, HEAD or fully qualified local ref','HEAD']]:[]),
        ['source',mapped?(three?'Common ancestor compiler source path (repository-relative)':'Earlier / baseline compiler source path (repository-relative)'):working?'Compiler source path in both baseline and saved working copy (repository-relative)':'Compiler source path, repository-relative (forward slashes)',working&&!mapped?suggestWorkingPath(repo,activeUri):''],
        ['companion',mapped?(three?'Common ancestor Spectral HTML companion path (repository-relative)':'Earlier / baseline Spectral HTML companion path (repository-relative)'):working?'Spectral HTML companion path in both baseline and saved working copy (repository-relative)':'Spectral HTML companion path, repository-relative (forward slashes)',null]]){
        if(vscode.workspace.isTrusted===false)return;
        const answer=await vscode.window.showInputBox({prompt,value:value===null?args.source+'.html':value,ignoreFocusOut:true});
        if(answer===undefined)return;args[key]=answer;
    }
    if(mapped){
        if(vscode.workspace.isTrusted===false)return;
        if(three){
            const leftSource=await vscode.window.showInputBox({prompt:'Left committed compiler source path (repository-relative)',value:args.source,ignoreFocusOut:true});
            if(leftSource===undefined||vscode.workspace.isTrusted===false)return;
            const leftCompanion=await vscode.window.showInputBox({prompt:'Left committed Spectral HTML companion path (repository-relative)',value:leftSource===args.source?args.companion:leftSource+'.html',ignoreFocusOut:true});
            if(leftCompanion===undefined||vscode.workspace.isTrusted===false)return;
            args.leftSource=leftSource;args.leftCompanion=leftCompanion;
        }
        const suggestion=working?suggestWorkingPath(repo,activeUri):'';
        const source=await vscode.window.showInputBox({prompt:(working?'Saved working':three?'Right committed':'Later committed')+' compiler source path (repository-relative)',value:suggestion||args.source,ignoreFocusOut:true});
        if(source===undefined||vscode.workspace.isTrusted===false)return;
        const companion=await vscode.window.showInputBox({prompt:(working?'Saved working':three?'Right committed':'Later committed')+' Spectral HTML companion path (repository-relative)',value:source===args.source?args.companion:source+'.html',ignoreFocusOut:true});
        if(companion===undefined||vscode.workspace.isTrusted===false)return;
        args.rightSource=source;args.rightCompanion=companion;
    }
    if(vscode.workspace.isTrusted===false)return;
    return args;
}
module.exports={readInWorker,historyInput,readOnlyNavigation,verifyHistoryCapture,createHistoricalSourceRegistry,pickHistoryArgs,suggestWorkingPath};
