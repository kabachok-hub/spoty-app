// Executed only in a dedicated music view. No storage, forms, network or host bridge.
(() => {
  const spotify = location.origin === 'https://open.spotify.com'
  const path = location.pathname.replace(/^\/intl-[a-z-]+\//, '/').replace(/\/$/, '')
  if (!spotify && location.origin !== 'https://music.yandex.ru') return null
  if (document.querySelector('input[type=password], [data-testid="login-button"], [data-testid="login-button-link"]')) return null
  const signed = !!document.querySelector('[data-testid="user-widget-link"],[data-testid="user-widget-avatar"],[class*="UserProfile_root"],[class*="UserAvatar_root"]')
  if (path === '' || path === '/home' || (!spotify && path === '/collection')) return signed ? {home:true} : null
  if (path!=='/collection' && !/^\/(collection\/(tracks|artists|albums|playlists)|playlists?\/(?:lk\.)?[\w-]+|users\/[\w.-]+\/playlists\/\d+)$/.test(path)) return null
  if (spotify && /продолжить в приложении spotify|continue in the spotify app/i.test(document.body?.innerText||'')) {
    const close=[...document.querySelectorAll('button,[role=button],a')].find(el=>
      /^(закрыть|close)$/i.test(el.innerText?.trim()) && el.getClientRects().length &&
      (!el.href || el.href===location.href || el.getAttribute('href')==='#'))
    if(close){close.click();return null}
  }
  const root = document.querySelector('main,[role=main],[class*="MainPage_root"]') || (spotify ? document.body : document.querySelector('[class*="CollectionPage"],[class*="PlaylistPage"],[class*="Page_root"]'))
  if (!root) return null
  const kind = path.startsWith('/collection/') ? path.split('/').pop() : 'tracks'
  const text = el => (el?.innerText || el?.getAttribute('title') || '').trim().split('\n')[0].trim().slice(0,250)
  const links = (el,part) => [...el.querySelectorAll('a[href*="/'+part+'/"]')].filter(a => a.origin === location.origin)
  const yText = el => (el?.getAttribute('aria-label') || el?.getAttribute('title') || el?.innerText || el?.textContent || '').replace(/\s+/g,' ').trim().slice(0,250)
  const rows = []
  const layout=()=>({yandex:spotify?undefined:{
    empty:!!root.querySelector('[class*="EmptyState_root"],[class*="EmptyBlock_root"],[data-test-id="EMPTY_STATE"]') &&
      /пока (?:здесь )?пусто|здесь пока ничего нет|нет (?:любимых |сохранённых |сохраненных )?(?:альбомов|треков|плейлистов|исполнителей)|вы (?:ещё |еще )?не добавили|вы пока не подписаны|no (?:saved |liked )?(?:albums|tracks|playlists|artists) yet/i.test(root.innerText||''),
    busy:!!root.querySelector('[aria-busy=true],[class*="Skeleton"]'),
    failed:/не удалось загрузить|что-то пошло не так|попробуйте обновить/i.test(root.innerText||'')
  },navs:document.querySelectorAll('nav').length,aside:document.querySelectorAll('aside').length,lib:!!document.querySelector('#Desktop_LeftSidebar_Id'),hasShelf:!!shelfNode,images:root.querySelectorAll('img').length,links:root.querySelectorAll('a[href]').length,items:root.querySelectorAll('li,[role=listitem]').length,visible:document.visibilityState==='visible',appPrompt:/продолжить в приложении spotify|continue in the spotify app/i.test(document.body?.innerText||'')})
  function findShelf(){
    // Desktop library is a separate virtual list, often without a named landmark.
    const desktop=document.getElementById('Desktop_LeftSidebar_Id')
    if(desktop && desktop.querySelector('img,li,[role=listitem]'))return desktop
    const areas=[...document.querySelectorAll('#Desktop_LeftSidebar_Id,.Root__nav-bar,[data-testid="library-container"],[data-testid="rootlist-container"],[data-testid="left-sidebar"],[aria-label*="медиатек" i],[aria-label*="Library" i],nav,aside,[role=navigation]')]
    const labels=/^(?:исполнитель|артист|artist|альбом|album|ep|мини-альбом|сингл|single|плейлист|playlist)(?:\s|$)/im
    const usable=x=>x && x!==document.body && !x.contains(root) && !root.contains(x) && x.getClientRects().length && (labels.test(x.innerText||'') || x.querySelector('a[href*="/collection/tracks"]'))
    const best=areas.find(x=>usable(x)&&x.querySelectorAll('img,li,[role=listitem]').length>1)
    if(best)return best
    for(const el of document.querySelectorAll('a[href*="/collection/tracks"],[role=button],button,li,[role=listitem],h2')){
      if(root.contains(el)||el.closest('footer,form,[data-testid="now-playing-bar"]')) continue
      if(!/^(?:моя медиатека|медиатека|your library|любимые треки|liked songs)$/im.test(el.innerText||'') && !labels.test(el.innerText||''))continue
      for(let node=el.parentElement;node && node!==document.body && !node.contains(root);node=node.parentElement){
        if(usable(node) && (node.querySelectorAll('img').length>1 || node.querySelectorAll('li,[role=listitem]').length>1))return node
      }
    }
    return areas.find(usable)
  }
  const shelfNode=spotify && findShelf()
  const sidebar=spotify && typeof labShelf!=='undefined' && labShelf===true
  if(spotify && (path==='/collection' || sidebar)){
    const shelf=shelfNode || root
    if(sidebar && shelf===root)return null
    let missed=0
    const cards=shelf.querySelectorAll('li,[role=listitem],[role=row],[data-testid="library-item"],[data-testid="card-container"],[role=button],button,img,a[href]')
    const types=/^(исполнитель|артист|artist|альбом|album|ep|мини-альбом|сингл|single|плейлист|playlist)(?:\s*[•·\-]\s*|\s+|$)(.*)$/i
    const clean=t=>(t||'').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim()
    const label=(el,attr)=>clean((el.getAttribute(attr)||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent).join(' '))
    let first
    const visited=new Set()
    for(const card of cards){
      let row=card.closest('li,[role=listitem],[role=row],[data-testid="library-item"],[data-testid="card-container"]') || card
      if(row===card && !row.matches('li,[role=listitem],[role=row]')){
        for(let i=0;i<6 && row.parentElement && row.parentElement!==shelf;i++){
          if(row.parentElement.querySelectorAll('img').length>1)break
          row=row.parentElement
          if(row.querySelector('img') && row.querySelector('p,span'))break
        }
      }
      if(visited.has(row)||row.closest('footer,[hidden],[data-testid*="recommendation"],[data-testid="now-playing-bar"]')||row.querySelectorAll('img').length>1)continue
      visited.add(row)
      const button=row.querySelector('[aria-labelledby],[aria-describedby],[role=button],button[aria-label]')||row
      const lines=(row.innerText||'').split(/\n+/).map(clean).filter(Boolean)
      const parts=[...row.querySelectorAll('span,p,small,[dir]')].map(e=>clean(e.textContent)).filter(Boolean)
      const described=label(button,'aria-describedby')
      const labelled=label(button,'aria-labelledby')
      const aria=clean(button.getAttribute('aria-label')||labelled).match(/^(.+?)\s+(исполнитель|артист|artist|альбом|album|ep|мини-альбом|сингл|single|плейлист|playlist)(?:\s*[•·]\s*(.+))?$/i)
      const tag=[described,...lines.slice(1),...parts,aria?.[2]].map(t=>t?.match(types)).find(Boolean)
      const type=tag?(/^(исполнитель|артист|artist)$/i.test(tag[1])?'artist':/^(альбом|album|ep|мини-альбом|сингл|single)$/i.test(tag[1])?'album':'playlist'):null
      const link=[row,...row.querySelectorAll('a[href]')].find(a=>a.origin===location.origin && /^\/(?:intl-[a-z-]+\/)?(?:album|playlist|artist)\/[a-zA-Z0-9]{22}\/?$/.test(a.pathname) && (!type||a.pathname.includes('/'+type+'/')))
      const url=link?.pathname.replace(/^\/intl-[a-z-]+\//,'/').replace(/\/$/,'')
      const category=type || url?.split('/')[1]
      if(!category || row.querySelector('a[href*="/track/"],a[href*="/collection/tracks"]'))continue
      const name=clean(aria?.[1]||text(link)||labelled||(lines.length===1 && parts.length>1 ? parts[0]:lines[0])||parts[0])
      if(!name || /^(любимые треки|liked songs)$/i.test(name))continue
      const artist=category==='album'?clean(text(links(row,'artist')[0])||aria?.[3]||tag?.[2]||lines.slice(2).join(' ')).replace(/^[•·\s]+/,''):''
      if(category==='album'&&!artist){missed++;continue}
      const href=url|| (category==='playlist'?'':'local:'+category+':'+name+'|'+artist)
      if(!href){missed++;continue}
      if(rows.some(i=>i.href===href))continue
      rows.push({href,name,artist,album:'',category})
      first ||= row
    }
    let scroll=first||shelf.querySelector('li,[role=listitem],img')||shelf
    while(scroll && !(scroll.clientHeight>100 && scroll.scrollHeight>scroll.clientHeight+3 && /(auto|scroll)/.test(getComputedStyle(scroll).overflowY)))scroll=scroll.parentElement
    scroll ||= [...shelf.querySelectorAll('*')].find(x=>x.scrollHeight>x.clientHeight+3 && /(auto|scroll)/.test(getComputedStyle(x).overflowY)) || document.scrollingElement
    const end=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<5
    if(!end)scroll.scrollTop+=Math.max(80,Math.floor(scroll.clientHeight*.52))
    return {path:'/collection',rows,end,missed,layout:{...layout(),cards:cards.length,visited:visited.size,imagesInShelf:shelf.querySelectorAll('img').length,top:scroll.scrollTop,height:scroll.scrollHeight},height:scroll.scrollHeight,scroll:scroll.scrollTop,signed}
  }
  const expected=spotify && path==='/collection/tracks' ? Number((root.innerText||'').slice(0,400).match(/(\d+)\s+(?:трек(?:ов|а)?|songs?|tracks?)(?:\s|$|,|•)/i)?.[1])||undefined : undefined
  let first
  // Some Yandex rows have a play button and title instead of a track link.
  const cardsY = '[class*="HorizontalCardContainer_root"],[class*="HorizontalCard_root"],[class*="Track_root"],[data-test-id="TRACK"],[data-testid="track"],[role=listitem],li'
  const excludedY = 'footer,nav,aside,[hidden],[class*="Recommendation"],[class*="PlayerBar"],[class*="SimilarTracks"]'
  // Accessibility wrappers may hide an entire rendered list from a screen reader.
  const excludedCard = el => !!el.closest(excludedY) ||
    (!!el.closest('[aria-hidden=true]') && (!el.getClientRects().length || getComputedStyle(el).visibility==='hidden'))
  const yArtist = row => links(row,'artist').map(a=>{
    const visible=(a.innerText||'').trim().split('\n')[0].trim()
    const label=yText(a)
    if(visible && visible!==label)return visible
    return label.replace(/\s+(?:Есть ваш лайк|Вам нравится|Liked)$/i,'')
      .replace(/^(?:Артист|Исполнитель|Artist)\s+/i,'').trim()
  }).find(Boolean) || text(row.querySelector('[class*="_artists"],[class*="_artistName"],[class*="Meta_artist"]'))
  if(!spotify && kind==='tracks'){
    for(const row of root.querySelectorAll(cardsY)){
      if(excludedCard(row) || links(row,'track').length)continue
      const titles=row.querySelectorAll('[class*="Meta_title"],[class*="Track_title"],[class*="HorizontalCard_title"],[data-test-id="TRACK_TITLE"]')
      const name=text(titles[0]),artist=yArtist(row)
      if(!name || [...titles].some(el=>text(el)!==name))continue
      if(!artist || !name)continue
      const album=text(links(row,'album')[0])
      rows.push({href:'row:'+JSON.stringify([artist,name,album]).slice(0,296),name,artist,album})
      first ||= row
    }
  }
  const singular = kind.slice(0,-1)
  const anchors = links(root,singular)
  if (kind === 'playlists' && spotify) {
    const shelf = document.querySelector('[data-testid="library-container"],[aria-label="Your Library"],[data-testid="rootlist-container"]')
    if (shelf && !anchors.length) anchors.push(...links(shelf,'playlist'))
  }
  if (kind === 'playlists' && !spotify) {
    // The cover and title may be two empty anchors on the same collection card.
    const candidates=links(document,'playlists').filter(a=>
      /^\/(?:users\/[\w.-]+\/playlists\/3|playlists\/lk\.[\w-]+)\/?$/.test(a.pathname) &&
      !a.closest('[hidden],[class*="Recommendation"],[class*="PlayerBar"],footer'))
    const explicit=candidates.filter(a=>a.closest('nav,aside') ||
      /мне нравится|любимые треки|liked songs/i.test(yText(a)+' '+yText(a.closest('li,article,[role=listitem],[class*="Card_root"]'))))
    const shortcuts=explicit.length ? explicit : candidates.filter(a=>root.contains(a) && a.pathname.startsWith('/playlists/lk.'))
    const paths=new Set(shortcuts.map(a=>a.pathname.replace(/\/$/,'')))
    if(paths.size===1){
      rows.push({href:[...paths][0],name:'Мне нравится',artist:'',album:''})
      first=shortcuts.find(a=>root.contains(a)) || root
    }
    anchors.push(...links(root,'playlists'))
  }
  for (const a of anchors) {
    const href = a.pathname.replace(/^\/intl-[a-z-]+\//, '/').replace(/\/$/, '')
    if(!spotify && kind==='playlists' && rows[0]?.href===href)continue
    if (!/^(?:\/(?:album\/\d+\/)?(?:track|artist|album|playlist|playlists)\/[\w-]+|\/playlists\/lk\.[\w-]+|\/users\/[\w.-]+\/playlists\/\d+)$/.test(href)) continue
    let row = a.closest('[data-testid="tracklist-row"], [role=row], [data-testid="card-container"], [class*="Track_root"], [class*="Card_root"], li, article')
    if(!spotify){
      if(excludedCard(a)) continue
      row=a.closest(cardsY+', [class*="Card_root"], [role=row], article') || row
      if(kind==='tracks'){
        // A title and its artist may be siblings of separate nested card containers.
        for(let node=a.parentElement; node && node!==root; node=node.parentElement){
          if(links(node,'track').some(link=>link.pathname!==a.pathname)) break
          if(yArtist(node)){row=node;break}
        }
      }
    }
    if (!row) {
      row = a.parentElement
      for (let i=0; row && row!==root && row.parentElement && i<5 && !links(row,'artist').length && row.parentElement!==root; i++) {
        if (new Set(links(row.parentElement,singular).map(x=>x.pathname)).size>1) break
        row = row.parentElement
      }
    }
    if (!row || row.closest('footer,[data-testid="recommendations"],[class*="Recommendations_root"]')) continue
    if (kind==='tracks' && (spotify || (!row.matches(cardsY) && !/^\/(?:album\/\d+\/)?track\/\d+$/.test(href))) && !row.matches('[data-testid="tracklist-row"],[role=row],[class*="Track_root"],li') && !row.closest('[role=grid],[role=list],[class*="TrackList"],[class*="PlaylistPage"]')) continue
    const cardTitle=!spotify && row.querySelector('[class*="Meta_title"],[class*="Card_title"],[data-test-id="TRACK_TITLE"]')
    const accessible=!spotify && yText(a)
    const likedArtist=kind==='artists' && accessible && accessible.match(/^(?:Артист|Исполнитель|Artist)\s+(.+?)\s+(?:Есть ваш лайк|Вам нравится|Liked)$/i)
    const name = (likedArtist && likedArtist[1]) || (!spotify && text(cardTitle)) || text(a) || accessible || text(row.querySelector('[data-testid="card-title"],[class*="_title"],[dir=auto]'))
    if (!name || (spotify && row.closest('[hidden],[aria-hidden=true]'))) continue
    const artist = spotify ? links(row,'artist').map(text).find(Boolean) || '' : yArtist(row)
    if ((kind==='tracks' || kind==='albums') && !artist) continue
    if (!spotify && kind==='tracks' && new Set(links(row,'track').map(x=>x.pathname)).size>1) continue
    const album = kind==='tracks' ? text(links(row,'album').find(x=>!x.pathname.includes('/track/'))) : ''
    const credits=spotify&&kind==='tracks'?links(row,'artist').map(a=>({name:text(a),id:a.pathname.split('/artist/')[1]?.split('/')[0]})):undefined
    rows.push({href,name,artist,album,credits})
    first ||= row
  }

  if (spotify && kind==='artists') {
    const shelf=document.querySelector('[data-testid="library-container"],[aria-label="Your Library"],[aria-label="Моя медиатека"]')
    const cards=[...root.querySelectorAll('li,[role=listitem],[data-testid="card-container"],[data-testid="artist-card"],[role=button],img')]
    if(shelf) cards.push(...shelf.querySelectorAll('li,[role=listitem]'))
    for(const card of cards){
      if(card.closest('footer,header,[hidden],[aria-hidden=true],[data-testid*="recommendation"],[data-testid="now-playing-bar"]')) continue
      let row=card
      for(let i=0; row && row!==root && i<6; i++,row=row.parentElement){
        const lines=(row.innerText||'').trim().split(/\n+/).map(x=>x.trim()).filter(Boolean)
        if(!lines.length)continue
        if(lines.length>3 || row.querySelectorAll('img').length>1) break
        const artist=links(row,'artist')[0]
        const tagged=lines.some(s=>/^(исполнитель|артист|artist)$/i.test(s))
        if(shelf?.contains(row) && !tagged) continue
        if(!artist && !tagged && !row.matches('[data-testid="artist-card"]') && !(row.matches('li,[role=listitem]') && row.querySelector('img') && lines.length===1)) continue
        if(row.querySelector('a[href*="/album/"],a[href*="/playlist/"],a[href*="/track/"]')) break
        const name=text(artist)||lines[0]
        if(!name || /^(исполнители|artists|исполнитель|artist|подписаться|follow)$/i.test(name)) break
        if(!rows.some(x=>x.name===name))rows.push({name,artist:'',album:'',href:artist?.pathname.replace(/^\/intl-[a-z-]+\//,'/')||'local:'+name})
        first ||= row
        break
      }
    }
  }
  // Compact Spotify rows can be buttons with plain text instead of links.
  if (spotify && kind==='tracks' && !rows.length) {
    const known = new Set(rows.map(r=>r.name+'\n'+r.artist))
    for (const mark of root.querySelectorAll('img, [data-testid="tracklist-row"], [data-testid="track-row"], [role="listitem"]')) {
      if (mark.closest('nav,aside,footer,header,[hidden],[aria-hidden=true],[data-testid*="recommendation"],[data-testid="now-playing-bar"]')) continue
      let row=mark
      for (let depth=0; row && row!==root && depth<9;depth++,row=row.parentElement) {
        const rect=row.getBoundingClientRect()
        if (rect.height>115 || row.querySelectorAll('img').length>1) break
        if (rect.height<32 || rect.width<155) continue
        const lines=row.innerText.split(/\n+/).map(x=>x.trim()).filter(x=>x && !/^(?:E|Explicit|[0-9]+:[0-9]{2})$/i.test(x))
        if (/^\d+$/.test(lines[0]) && lines.length>2 && /^\d+$/.test(row.firstElementChild?.innerText?.trim()||'')) lines.shift()
        if (lines.length<2 || lines.length>4) continue
        if (!row.matches('li,[role=listitem],[role=row],[data-testid*="track"],[role=button]') && !row.querySelector('button,[role=button],a[href*="/track/"]')) continue
        const link=links(row,'track')[0]
        const name=(link && url?.startsWith('/'+category+'/')?text(link):'')||lines[0]
        const artist=links(row,'artist').map(text).find(Boolean)||lines[1].replace(/^(?:E|Explicit)\s+/i,'').replace(/\s+[•·]\s+.*$/,'')
        if(!name || !artist || name===artist) continue
        const key=name+'\n'+artist
        const href=link?.pathname.replace(/^\/intl-[a-z-]+\//,'/')||'local:'+key
        if (!known.has(key) && !rows.some(r=>r.href===href)) {
          rows.push({href,name,artist,album:''})
          known.add(key)
          first ||= row
        }
        break
      }
    }
  }
  let scroller = first || root
  while(scroller && !(scroller.clientHeight>120 && scroller.scrollHeight>scroller.clientHeight+3 && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement
  scroller ||= document.scrollingElement
  if(spotify && scroller===document.scrollingElement && first){
    for(let n=first.parentElement;n && n!==document.body;n=n.parentElement){
      if(n.clientHeight>120 && n.scrollHeight>n.clientHeight+10){scroller=n;break}
    }
  }
  const end = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 5
  if(rows.length && !window.__musicLabStarted){
    window.__musicLabStarted=true
    scroller.scrollTop=0
    return {path,hasShelf:!!shelfNode,rows,end:false,layout:layout(),expected,scroll:0,height:scroller.scrollHeight,signed}
  }
  if ((first || (spotify && kind==='tracks' && root.querySelector('img'))) && !end) scroller.scrollTop += Math.max(70, Math.floor(scroller.clientHeight*.42))
  return {path, hasShelf:!!shelfNode, rows, end, layout:{...layout(),expected,top:scroller.scrollTop,height:scroller.scrollHeight}, expected, scroll:scroller.scrollTop, height:scroller.scrollHeight, signed}
})()
