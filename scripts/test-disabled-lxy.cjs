const assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm');
const DEAD='LXY-🇸🇬新加坡专线01|BGP|流媒体',GOOD='LXY-🇯🇵日本高速02|BGP|CUCM';
for(const file of ['mainline.js','mainline.min.js'])for(const args of [{},{browse:'tagss'},{process:'true'},{notagss:'true'}]){
 const c={$arguments:args};vm.createContext(c);vm.runInContext(fs.readFileSync(file,'utf8'),c);
 const d=c.main({proxies:[{name:DEAD},{name:GOOD},{name:'TAG-🇸🇬 新加坡 03丨1x SG'}]});
 assert.ok(!d.proxies.some(n=>n.name===DEAD),'explicit dead node must be removed from raw output');
 for(const g of d['proxy-groups'])assert.ok(!g.proxies.includes(DEAD),g.name);
 assert.ok(d.proxies.some(n=>n.name===GOOD),'working LXY node preserved');
}
console.log('PASS: explicitly disabled LXY absent from all outputs; working LXY preserved');
