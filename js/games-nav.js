(function(w){
 const original=w.renderHome;
 if(typeof original!=='function')return;
 w.renderHome=function(...args){
  const value=original.apply(this,args);
  const app=document.getElementById('app');
  if(app&&!document.getElementById('mafiaLink')){
   const links=document.createElement('div');
   links.className='home-game-links';
   const link=document.createElement('a');
   link.id='mafiaLink';
   link.href='mafia/index.html';
   link.textContent='Мафия · голос и видео';
   links.append(link);
   app.append(links);
  }
  return value;
 };
})(window);
