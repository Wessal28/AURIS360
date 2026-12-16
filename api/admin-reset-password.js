'use strict';
// Compatibility route. Keep one server-side permission boundary for temporary
// passwords, including status, company scope, granular access and protected users.
const administer=require('./user-administration.js');
module.exports=async function(req,res){
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 return administer({...req,body:{...(req.body||{}),action:'set_password'}},res);
};
