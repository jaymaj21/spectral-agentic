// Actual generated static navigation script from disposable Tcl export.
// VM is deliberately disconnected from user files, network and real UI.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert/strict');
const [scriptPath,key,grepPath,target] = process.argv.slice(2);
const script = fs.readFileSync(scriptPath, 'utf8');
const calls = [];
const context = vm.createContext({window:{},document:{},console:{log(){}},Number,Object,Array});
new vm.Script(script, {filename:'generated-walkthrough.js'}).runInContext(context, {timeout:1000});
assert.equal(Buffer.from(context.externalContent[key], 'base64').toString('utf8'), '<html><div id="editor">embedded target</div></html>');
assert.equal(Buffer.from(context.externalContent[grepPath], 'base64').toString('utf8'), 'one\ntwo\n');
assert.equal(Object.getPrototypeOf(context.externalContent),null);
const select = context.selectText;
context.selectText = id => calls.push(['select',id]);
context.showWalkthroughContent = (id,file) => calls.push(['walk',id,file]);
context.showGrepLineWalkthroughContent = (line,file) => calls.push(['grep',line,file]);
const link = attrs => ({getAttribute:n=>attrs[n]??null});
assert.equal(context.spectralNavigation(link({'data-spectral-action':'select','data-spectral-go':target})),false);
assert.equal(context.spectralNavigation(link({'data-spectral-action':'walkthrough','data-spectral-go':target,'data-spectral-key':key})),false);
assert.equal(context.spectralNavigation(link({'data-spectral-action':'grep','data-spectral-go':'2','data-spectral-key':grepPath})),false);
context.spectralNavigation(link({'data-spectral-action':'grep','data-spectral-go':'2;evil()','data-spectral-key':grepPath}));
context.spectralNavigation(link({'data-spectral-action':'walkthrough','data-spectral-go':target,'data-spectral-key':'missing'}));
assert.deepEqual(calls,[['select',target],['walk',target,key],['grep',2,grepPath]]);
const nodes=[{getAttribute:n=>n==='data-spectral-target-id'?target:null,scrollIntoView(){calls.push('scroll');}},
             {getAttribute:n=>n==='data-spectral-target-id'?'other':null},
             {getAttribute:n=>n==='data-spectral-target-id'?target:null}];
const range={setStartBefore:n=>calls.push(['start',n]),setEndAfter:n=>calls.push(['end',n])};
context.document={getElementById:id=>id===target?nodes[0]:null,
    querySelectorAll:s=>{assert.equal(s,'[data-spectral-target-id],[data-spectral-line-id]');return nodes;},
    createRange:()=>range};
context.window={getSelection:()=>({removeAllRanges(){},addRange:r=>assert.equal(r,range)})};
select(target);
assert.deepEqual(calls.slice(-3),[['start',nodes[0]],['end',nodes[2]],'scroll']);
console.log('actual navigation JS contract passed (literal keys, fixed dispatch, exact grouped range)');
