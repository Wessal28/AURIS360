'use strict';
module.exports=async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(!process.env.CRON_SECRET || req.headers.authorization!=='Bearer '+process.env.CRON_SECRET)
    return res.status(401).json({error:'Unauthorised'});
  if(process.env.AURIS_PHOTO_INSPECTIONS!=='true')return res.status(200).json({enabled:false});
  try {
    const result=await require('../server/photo-worker.cjs').tick();
    return res.status(result.ok?200:503).json(result);
  } catch {return res.status(503).json({ok:false});}
};
