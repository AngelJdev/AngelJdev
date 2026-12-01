const excluded = /(^|\/)(?:\.?venv|env|virtualenv|node_modules|site-packages|vendor|dist|build|coverage|__pycache__|\.dart_tool|\.next|\.expo|\.gradle|Pods|Carthage|obj|bin|target)(\/|$)/i;
const extensionNames = {js:'JavaScript',jsx:'JavaScript',mjs:'JavaScript',cjs:'JavaScript',ts:'TypeScript',tsx:'TypeScript',py:'Python',ipynb:'Jupyter Notebook',dart:'Dart',kt:'Kotlin',kts:'Kotlin',java:'Java',cs:'C#',cpp:'C++',cc:'C++',cxx:'C++',hpp:'C++',ino:'C++',c:'C',h:'C',html:'HTML',htm:'HTML',css:'CSS',scss:'SCSS',sass:'SCSS',sql:'SQL',swift:'Swift',m:'Objective-C',mm:'Objective-C',php:'PHP',rb:'Ruby',go:'Go',rs:'Rust',sh:'Shell',ps1:'PowerShell',lua:'Lua'};
const groups = {
  'Lenguajes':['JavaScript','TypeScript','Python','Dart','Kotlin','Java','C#','C++','SQL','HTML','CSS','Swift','PHP','Ruby','Go','Rust','Shell','PowerShell'],
  'Web y móvil':['React','React Native','React Native Paper','Expo','Flutter','Angular','Vite','Tailwind CSS','React Router','Axios','Socket.IO','Framer Motion','Recharts','Formik','Yup','Node.js','Express','NestJS','FastAPI','Unity'],
  'Datos e IA':['MySQL','PostgreSQL','MongoDB','Redis','Firebase','Mongoose','Sequelize','Prisma','Python','Jupyter','Scikit-learn','Pandas','NumPy','Gemini'],
  'Herramientas e IoT':['Docker','Keycloak','Git','GitHub','GitHub Pages','Swagger','Postman','Jest','ESLint','Figma','Arduino','ESP32','Wemos D1 Mini','MQTT','Wear OS','Android TV','JWT','Nodemailer','Bcrypt','localStorage']
};
const aliases = {'Node.js':'node[ ._-]?js','NestJS':'nest[ ._-]?js','Express':'express(?:[ ._-]?js)?','React':'react(?![ _-]*native|[ _-]*router)','React Native':'react[ _-]*native','React Native Paper':'react[ _-]*native[ _-]*paper','Tailwind CSS':'tailwind(?:[ _-]*css)?','React Router':'react[ _-]*router','Socket.IO':'socket[ ._-]*io','Framer Motion':'framer[ _-]*motion','Scikit-learn':'scikit[ _-]*learn|sklearn','Jupyter':'jupyter(?:[ _-]*notebook)?','Pandas':'pandas','NumPy':'numpy','Gemini':'(?:google[ _-]*)?gemini','Wemos D1 Mini':'wemos[ _-]*d1[ _-]*mini','Wear OS':'wear[ _-]*os','Android TV':'android[ _-]*tv','GitHub Pages':'github[ _-]*pages','JWT':'jwt|json[ _-]*web[ _-]*tokens?','Bcrypt':'bcrypt(?:js)?'};
export async function auditTechnologies(repo, request) {
  const prefix=`https://api.github.com/repos/${repo.full_name}`;
  const response=await request(`${prefix}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`);
  let files=response.tree;
  if(response.truncated){files=[];const queue=[{ref:repo.default_branch,prefix:''}];while(queue.length){const item=queue.shift();const tree=await request(`${prefix}/git/trees/${encodeURIComponent(item.ref)}`);for(const entry of tree.tree){const path=item.prefix+entry.path;if(excluded.test(path))continue;if(entry.type==='tree')queue.push({ref:entry.sha,prefix:path+'/'});else files.push({...entry,path});}}}
  files=files.filter(file=>file.type==='blob'&&!excluded.test(file.path)&&!/(?:\.min\.(?:js|css)|\.d\.ts|\.g\.dart|\.freezed\.dart)$/.test(file.path));
  const languages={};const evidence={};
  for(const file of files){const extension=file.path.split('.').at(-1).toLowerCase();const name=file.path.split('/').at(-1)==='Dockerfile'?'Dockerfile':extensionNames[extension];if(!name)continue;languages[name]=(languages[name]||0)+(file.size||0);evidence[name]??=file.path;}
  const technologies=new Map();
  for(const [name,path] of Object.entries(evidence))technologies.set(name,{name,category:name==='Dockerfile'?'Herramientas e IoT':'Lenguajes',sources:[{kind:'Código',path,url:`https://github.com/${repo.full_name}/blob/${repo.default_branch}/${path.split('/').map(encodeURIComponent).join('/')}`}]});
  const documents=repo.name==='AngelJdev'?[]:files.filter(f=>/\.(?:md|rst|txt)$/i.test(f.path)&&!/(?:license|changelog|requirements|package-lock|yarn.lock)/i.test(f.path));
  for(const document of documents){
    const body=await request(`${prefix}/git/blobs/${document.sha}`);
    const text=Buffer.from(body.content.replace(/\s/g,''),'base64').toString('utf8');
    const url=`https://github.com/${repo.full_name}/blob/${repo.default_branch}/${document.path.split('/').map(encodeURIComponent).join('/')}`;
    for(const [category,names] of Object.entries(groups))for(const name of names){const pattern=aliases[name]||name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');const regex=new RegExp(`(?:^|[^a-z0-9])(?:${pattern})(?=$|[^a-z0-9])`,'i');if(!regex.test(text))continue;const item=technologies.get(name)||{name,category,sources:[]};if(!item.sources.some(s=>s.kind.startsWith('Documentación')))item.sources.push({kind:'Documentación (puede incluir propuestas)',path:document.path,url});technologies.set(name,item);}
  }
  return {languages,technologies:[...technologies.values()].sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name))};
}
