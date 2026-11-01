(function(root){
  function profileIdentity(href){
    let url;try{url=new URL(href);}catch{return null;}
    if(!['www.facebook.com','facebook.com','m.facebook.com'].includes(url.hostname))return null;
    const numeric=url.pathname==='/profile.php'?url.searchParams.get('id'):url.pathname.match(/^\/(\d{5,20})\/?$/)?.[1];
    if(numeric&&/^\d{5,20}$/.test(numeric))return {userId:numeric};
    const username=url.pathname.match(/^\/([A-Za-z0-9.]+)\/?$/)?.[1];
    if(username&&!['profile.php','messages','groups','photo.php','photos','reel','watch','stories','me','settings','help','friends'].includes(username.toLowerCase()))return {username};
    return null;
  }
  function uniqueIdentity(links){
    const unique=new Map();
    for(const href of links){const identity=profileIdentity(href);if(identity)unique.set(JSON.stringify(identity),identity);}
    return unique.size===1?[...unique.values()][0]:null;
  }
  root.ChatRecipient={profileIdentity,uniqueIdentity};
  if(typeof module!=='undefined')module.exports=root.ChatRecipient;
})(globalThis);
