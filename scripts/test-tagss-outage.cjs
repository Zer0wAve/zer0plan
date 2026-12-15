const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const input = [
    {name:'LXY-🇸🇬新加坡高速01|BGP|CTCUCM', type:'ss', server:'203.0.113.1', port:443},
    {name:'TAG-🇸🇬 新加坡 03丨1x SG', type:'ss', server:'203.0.113.2', port:443},
    {name:'UR-手选', type:'socks5', server:'203.0.113.3', port:443},
];
for (const file of ['mainline.js', 'mainline.min.js']) {
    function render(args) {
        const ctx = {$arguments:args}; vm.createContext(ctx);
        vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
        return ctx.main({proxies:JSON.parse(JSON.stringify(input))});
    }
    for (const args of [{notagss:'true', browse:'tagss'}, {notagss:'true', process:'true'}]) {
        const d = render(args);
        const groups = Object.fromEntries(d['proxy-groups'].map(g=>[g.name,g]));
        assert.ok(d.proxies.every(p=>!p.name.startsWith('TAG-')));
        assert.ok(Object.keys(groups).every(n=>!n.startsWith('tagss')));
        assert.equal(groups['选择代理'].proxies[0], '故障转移');
        for (const n of ['AI故障转移','Google故障转移']) assert.deepEqual([...groups[n].proxies],['REJECT']);
        for (const n of ['AI服务','谷歌服务']) {
            assert.ok(groups[n].proxies.includes('住宅代理'));
            assert.ok(!groups[n].proxies.some(p=>p.startsWith('LXY-') || p==='DIRECT'));
        }
        const valid = new Set([...d.proxies.map(p=>p.name),...Object.keys(groups),'DIRECT','REJECT','REJECT-DROP']);
        for (const g of Object.values(groups)) for (const p of g.proxies || []) assert.ok(valid.has(p),p);
    }
    assert.ok(render({notagss:'false',browse:'tagss'}).proxies.some(p=>p.name.startsWith('TAG-')));
}
console.log('PASS: explicit TagSS outage removes TAG nodes/groups, browsing uses fallback, AI/Google fail closed with residential manual only; default unchanged');
