import unittest
import node_health as m
import node_health_publish as p
class HealthUpgrade(unittest.TestCase):
 def test_slow_success_is_degraded_not_dead(self):
  checks=m.observation([True,True],[0.3,4.0])
  self.assertEqual(checks,[True,True,False])
  self.assertEqual(m.evidence({},'x',checks,100)['state'],'degraded')
  self.assertEqual(m.observation([False,False],[8,8]),[False,False,False])
  self.assertEqual(m.observation([True,True],[0.3,0.8]),[True,True,True])
 def test_control_budget_is_two(self):self.assertEqual(m.CONTROL_CANDIDATES,2)
 def test_health_publication_accepts_current_mixed_safe_pool(self):
  good='LXY-🇯🇵日本高速02|BGP|CUCM'
  c={'proxies':[{'name':'TAG-one'},{'name':good}], 'proxy-groups':[{'name':n,'proxies':[good]} for n in ['Video','Telegram']]+[{'name':n,'proxies':['TAG-one',good]} for n in ['AI故障转移','Google故障转移']], 'rules':['DOMAIN-SUFFIX,gstatic.com,谷歌服务']}
  p.validate(c,{})
if __name__=='__main__':unittest.main()
