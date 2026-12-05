const FIREBASE_SDK_BASE = "https://www.gstatic.com/firebasejs/10.8.0";
const PUBLIC_FIREBASE_CONFIG = {
  projectId: "gen-lang-client-0050429980",
  appId: "1:430392829983:web:55c08652b088f4f0d18d2a",
  apiKey: "AIzaSyCVj0rHsze4z6hFK6w-xdocbRbytUbKQP8",
  authDomain: "gen-lang-client-0050429980.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-business-d3116d84-5b83-4553-9b41-ce75173d8ffe",
  storageBucket: "gen-lang-client-0050429980.firebasestorage.app",
  messagingSenderId: "430392829983"
};
const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write"
};

let firebaseConfig = {};
let app = null, auth = null, db = null, storage = null, provider = null;
let fbCollection = null, fbAddDoc = null, fbDoc = null, fbDeleteDoc = null, fbUpdateDoc = null, fbOnSnapshot = null, fbQuery = null, fbWhere = null, fbGetDocs = null, fbWriteBatch = null, fbGetDocFromServer = null;
let signInWithPopup = null, signInWithRedirect = null, getRedirectResult = null, signOut = null, fbCreateUserWithEmailAndPassword = null, fbSignInWithEmailAndPassword = null, fbUpdateProfile = null;
let ref = null, uploadBytesResumable = null, getDownloadURL = null, deleteObject = null;

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified
    }
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  return error;
}

async function testConnection() {
  if (!db || !fbGetDocFromServer || !fbDoc) return;
  try {
    await fbGetDocFromServer(fbDoc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

let resolveFirebaseInit = null;
const firebaseInitPromise = new Promise(resolve => { resolveFirebaseInit = resolve; });

async function initFirebaseSdk() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    firebaseConfig = await fetch("/api/firebase-config", { signal: controller.signal })
      .then(r => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .finally(() => clearTimeout(timer));

    if (!firebaseConfig || !firebaseConfig.apiKey) {
      firebaseConfig = await fetch("./firebase-applet-config.json")
        .then(r => (r.ok ? r.json() : {}))
        .catch(() => ({}));
    }
    if (!firebaseConfig || !firebaseConfig.apiKey) {
      firebaseConfig = { ...PUBLIC_FIREBASE_CONFIG };
    }

    if (firebaseConfig.apiKey) {
      const sdkTimeout = new Promise((_, reject) => setTimeout(() => reject(new Error("Firebase SDK load timeout")), 10000));
      const [appMod, authMod, fsMod, stMod] = await Promise.race([
        Promise.all([
          import(`${FIREBASE_SDK_BASE}/firebase-app.js`),
          import(`${FIREBASE_SDK_BASE}/firebase-auth.js`),
          import(`${FIREBASE_SDK_BASE}/firebase-firestore.js`),
          import(`${FIREBASE_SDK_BASE}/firebase-storage.js`)
        ]),
        sdkTimeout
      ]);

      signInWithPopup = authMod.signInWithPopup;
      signInWithRedirect = authMod.signInWithRedirect;
      getRedirectResult = authMod.getRedirectResult;
      signOut = authMod.signOut;
      fbCreateUserWithEmailAndPassword = authMod.createUserWithEmailAndPassword;
      fbSignInWithEmailAndPassword = authMod.signInWithEmailAndPassword;
      fbUpdateProfile = authMod.updateProfile;

      fbCollection = fsMod.collection;
      fbAddDoc = fsMod.addDoc;
      fbDoc = fsMod.doc;
      fbDeleteDoc = fsMod.deleteDoc;
      fbUpdateDoc = fsMod.updateDoc;
      fbOnSnapshot = fsMod.onSnapshot;
      fbQuery = fsMod.query;
      fbWhere = fsMod.where;
      fbGetDocs = fsMod.getDocs;
      fbWriteBatch = fsMod.writeBatch;
      fbGetDocFromServer = fsMod.getDocFromServer;

      ref = stMod.ref;
      uploadBytesResumable = stMod.uploadBytesResumable;
      getDownloadURL = stMod.getDownloadURL;
      deleteObject = stMod.deleteObject;

      app = appMod.initializeApp(firebaseConfig);
      auth = authMod.getAuth(app);
      db = firebaseConfig.firestoreDatabaseId
        ? fsMod.getFirestore(app, firebaseConfig.firestoreDatabaseId)
        : fsMod.getFirestore(app);
      storage = stMod.getStorage(app);
      provider = new authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      authMod.setPersistence(auth, authMod.browserLocalPersistence).catch(() => {});

      testConnection();

      getRedirectResult(auth).catch(e => {
        const info = describeAuthError(e);
        setInlineAuthError(info.summary, true);
        openAuthHelpModal(e);
      });
      authMod.onAuthStateChanged(auth, async fbUser => {
        if (fbUser) {
          workspaceUser = null;
          workspaceSessionToken = "";
          handleAuthState(fbUser);
          return;
        }
        if (!currentUser || !currentUser.workspaceAuth) {
          const restored = await restoreWorkspaceSession();
          if (!restored) handleAuthState(null);
        }
      });
    }
  } catch (err) {
    console.warn("Firebase SDK initialization deferred/skipped:", err?.message || err);
  } finally {
    resolveFirebaseInit?.();
  }
}
let authMode="none",workspaceSessionToken="",workspaceUser=null,staticHostMode=false;
const wsSnapshotSubs=new Map();
function staticReadDb(){
 try{return JSON.parse(localStorage.getItem("sera-static-ws-db")||"{}")}catch{return{}}
}
function staticWriteDb(dbObj){
 try{localStorage.setItem("sera-static-ws-db",JSON.stringify(dbObj))}catch{}
}
function workspaceHeaders(extra={}){
 const h={"x-requested-with":"fetch",...extra};
 if(workspaceSessionToken)h.authorization="Bearer "+workspaceSessionToken;
 return h;
}
function isWorkspaceMode(){return authMode==="workspace"||(workspaceUser&&!currentUser?.getIdToken)}
async function fetchWorkspaceDocs(coll,params=""){
 if(staticHostMode){
  const dbObj=staticReadDb();
  const list=Array.isArray(dbObj[coll])?dbObj[coll]:[];
  const uid=currentUser?.uid||workspaceUser?.uid||"";
  if(params.includes("mine=1")){
   return list.filter(d=>coll==="onlineProducts"?d.ownerUid===uid:d.uid===uid);
  }
  if(params.includes("district=")){
   const q=new URLSearchParams(params.replace(/^\?/,"")).get("district")||"";
   return list.filter(d=>String(d.district||"")===q);
  }
  return list;
 }
 const res=await fetch(`/api/workspace/docs/${encodeURIComponent(coll)}${params}`,{headers:workspaceHeaders()});
 const data=await res.json().catch(()=>({}));
 if(res.status===402&&data.subscriptionRequired&&data.subscription){applySubscriptionState(data.subscription,true)}
 if(!res.ok)throw new Error(data.error||"Workspace request failed");
 return Array.isArray(data.docs)?data.docs:[];
}
async function notifyWsCollection(coll){
 const subs=wsSnapshotSubs.get(coll);
 if(!subs||!subs.size)return;
 try{
  const docs=await fetchWorkspaceDocs(coll,"?mine=1");
  const snap={empty:docs.length===0,docs:docs.map(d=>({id:d.id,ref:{__wsRef:true,coll,id:d.id},data:()=>d}))};
  subs.forEach(cb=>{try{cb(snap)}catch{}});
 }catch(err){
  subs.forEach(cb=>{});
 }
}
function collection(targetDb,name){
 if(!isWorkspaceMode()&&targetDb)return fbCollection(targetDb,name);
 return{__wsColl:true,name};
}
function doc(targetDb,coll,id){
 if(!isWorkspaceMode()&&targetDb)return fbDoc(targetDb,coll,id);
 return{__wsRef:true,coll,id};
}
function where(field,op,value){return{__wsWhere:true,field,op,value}}
function query(target,...clauses){
 if(!isWorkspaceMode()&&!target?.__wsColl)return fbQuery(target,...clauses);
 return{__wsQuery:true,coll:target.name,clauses:clauses.filter(c=>c&&c.__wsWhere)};
}
async function getDocs(target){
 if(!isWorkspaceMode()&&!target?.__wsColl&&!target?.__wsQuery)return fbGetDocs(target);
 const coll=target.coll||target.name;
 const clauses=target.clauses||[];
 const distClause=clauses.find(c=>c.field==="district"&&c.op==="==");
 const mineClause=clauses.find(c=>c.field==="uid"||c.field==="ownerUid");
 let qs="";
 if(coll==="onlineProducts"&&distClause&&!mineClause){
  qs="?district="+encodeURIComponent(String(distClause.value||""));
 }else if(mineClause){
  qs="?mine=1";
 }
 const docs=await fetchWorkspaceDocs(coll,qs);
 return{empty:docs.length===0,docs:docs.map(d=>({id:d.id,ref:{__wsRef:true,coll,id:d.id},data:()=>d}))};
}
async function addDoc(target,data){
 if(!isWorkspaceMode()&&!target?.__wsColl)return fbAddDoc(target,data);
 const coll=target.name;
 if(staticHostMode){
  const dbObj=staticReadDb();
  const id="loc_"+Date.now()+"_"+Math.random().toString(36).slice(2,8);
  const entry={...data,id};
  if(!Array.isArray(dbObj[coll]))dbObj[coll]=[];
  dbObj[coll].unshift(entry);
  staticWriteDb(dbObj);
  await notifyWsCollection(coll);
  return{id,ref:{__wsRef:true,coll,id}};
 }
 const res=await fetch(`/api/workspace/docs/${encodeURIComponent(coll)}`,{
  method:"POST",headers:workspaceHeaders({"content-type":"application/json"}),body:JSON.stringify(data)
 });
 const out=await res.json().catch(()=>({}));
 if(res.status===402&&out.subscriptionRequired&&out.subscription){applySubscriptionState(out.subscription,true)}
 if(!res.ok)throw new Error(out.error||"Save failed");
 await notifyWsCollection(coll);
 return{id:out.id,ref:{__wsRef:true,coll,id:out.id}};
}
async function updateDoc(docRef,data){
 if(!isWorkspaceMode()&&!docRef?.__wsRef)return fbUpdateDoc(docRef,data);
 if(staticHostMode){
  const dbObj=staticReadDb();
  const arr=Array.isArray(dbObj[docRef.coll])?dbObj[docRef.coll]:[];
  const idx=arr.findIndex(d=>d.id===docRef.id);
  if(idx>=0){arr[idx]={...arr[idx],...data};staticWriteDb(dbObj);}
  await notifyWsCollection(docRef.coll);
  return{ok:true};
 }
 const res=await fetch(`/api/workspace/docs/${encodeURIComponent(docRef.coll)}/${encodeURIComponent(docRef.id)}`,{
  method:"PATCH",headers:workspaceHeaders({"content-type":"application/json"}),body:JSON.stringify(data)
 });
 const out=await res.json().catch(()=>({}));
 if(res.status===402&&out.subscriptionRequired&&out.subscription){applySubscriptionState(out.subscription,true)}
 if(!res.ok)throw new Error(out.error||"Update failed");
 await notifyWsCollection(docRef.coll);
 return out;
}
async function deleteDoc(docRef){
 if(!isWorkspaceMode()&&!docRef?.__wsRef)return fbDeleteDoc(docRef);
 if(staticHostMode){
  const dbObj=staticReadDb();
  const arr=Array.isArray(dbObj[docRef.coll])?dbObj[docRef.coll]:[];
  dbObj[docRef.coll]=arr.filter(d=>d.id!==docRef.id);
  staticWriteDb(dbObj);
  await notifyWsCollection(docRef.coll);
  return{ok:true};
 }
 const res=await fetch(`/api/workspace/docs/${encodeURIComponent(docRef.coll)}/${encodeURIComponent(docRef.id)}`,{
  method:"DELETE",headers:workspaceHeaders()
 });
 const out=await res.json().catch(()=>({}));
 if(res.status===402&&out.subscriptionRequired&&out.subscription){applySubscriptionState(out.subscription,true)}
 if(!res.ok)throw new Error(out.error||"Delete failed");
 await notifyWsCollection(docRef.coll);
 return out;
}
function onSnapshot(target,onNext,onError){
 const errHandler=err=>{
  if(typeof onError==="function")onError(err);
  else handleFirestoreError(err,OperationType.LIST,target?.coll||target?.name||"unknown");
 };
 if(!isWorkspaceMode()&&!target?.__wsColl&&!target?.__wsQuery&&fbOnSnapshot)return fbOnSnapshot(target,onNext,errHandler);
 const coll=target.coll||target.name;
 if(!wsSnapshotSubs.has(coll))wsSnapshotSubs.set(coll,new Set());
 const subs=wsSnapshotSubs.get(coll);
 subs.add(onNext);
 fetchWorkspaceDocs(coll,"?mine=1").then(docs=>{
  if(!subs.has(onNext))return;
  onNext({empty:docs.length===0,docs:docs.map(d=>({id:d.id,ref:{__wsRef:true,coll,id:d.id},data:()=>d}))});
 }).catch(err=>{if(onError)onError(err)});
 return()=>{subs.delete(onNext)};
}
function writeBatch(targetDb){
 if(!isWorkspaceMode()&&targetDb)return fbWriteBatch(targetDb);
 const ops=[];
 return{
  set(docRef,data){ops.push({op:"set",coll:docRef.coll,id:docRef.id,data})},
  delete(docRef){ops.push({op:"delete",coll:docRef.coll,id:docRef.id})},
  async commit(){
   if(!ops.length)return;
   if(staticHostMode){
    const dbObj=staticReadDb();
    const touched=new Set();
    ops.forEach(op=>{
     if(!Array.isArray(dbObj[op.coll]))dbObj[op.coll]=[];
     if(op.op==="delete"){dbObj[op.coll]=dbObj[op.coll].filter(d=>d.id!==op.id)}
     else if(op.op==="set"){
      const idx=dbObj[op.coll].findIndex(d=>d.id===op.id);
      const item={...(op.data||{}),id:op.id};
      if(idx>=0)dbObj[op.coll][idx]=item;else dbObj[op.coll].unshift(item);
     }
     touched.add(op.coll);
    });
    staticWriteDb(dbObj);
    for(const coll of touched)await notifyWsCollection(coll);
    return;
   }
   const res=await fetch("/api/workspace/batch",{
    method:"POST",headers:workspaceHeaders({"content-type":"application/json"}),body:JSON.stringify({ops})
   });
   const out=await res.json().catch(()=>({}));
   if(res.status===402&&out.subscriptionRequired&&out.subscription){applySubscriptionState(out.subscription,true)}
   if(!res.ok)throw new Error(out.error||"Batch failed");
   for(const coll of out.collections||[])await notifyWsCollection(coll);
  }
 };
}
let currentUser=null, productsData=[], salesData=[], moduleData={}, unsubscribeProducts=null, unsubscribeSales=null, unsubscribeDue=null, unsubscribeBkash=null, unsubscribeNagad=null, unsubscribeSchoolQuestions=null, unsubscribeSchoolDocuments=null, unsubscribeComputer=null, unsubscribeSchoolStudents=null, unsubscribePrintOrders=null;
let settingsStatusKey="settingsSavedForUser", deleteAllStatusKey="";
let onlineEnabled=false,onlineDistrict="",onlineSettingsReady=Promise.resolve();
let onlineCatalogRequest=0;
let cloudParentId="",cloudTrail=[],cloudCache={files:[],folders:[]},cloudPreviewObjectUrl=null;
let jarvisHistory=[],jarvisMemory=[],jarvisAttachment=null,jarvisSearchEnabled=true,jarvisVoiceEnabled=false,jarvisRecognition=null,jarvisInitialized=false,jarvisSending=false;
let shopPaymentSettings={bkash:"",bkashType:"Personal",nagad:"",nagadType:"Personal"},activeSellProduct=null,selectedSellMethod="cash";
let walletAccountingSettings={bkashOpening:0,bkashCommRate:4.1,nagadOpening:0,nagadCommRate:4.1};
let adminSessionToken="",adminPanelStatus={authenticated:false,needsSetup:false,envPasscodeConfigured:false,firebaseConfigured:false,configuredAdminEmail:""},adminOverviewCache=null,siteConfigState={noticeEnabled:false,noticeText:"",noticeTone:"info",maintenanceEnabled:false,maintenanceMessage:"",enableCloudUploads:true,enableAiAgents:true,enableOnlineCatalog:true,supportPhone:"",supportEmail:""};
let subscriptionState={
 state:"guest",active:true,locked:false,isAdmin:false,daysLeft:7,hoursLeft:168,
 trialEndsAt:0,paidUntil:0,activeUntil:0,
 plan:{enabled:true,trialDays:7,weeklyPrice:200,bkashNumber:"",bkashType:"Personal",nagadNumber:"",nagadType:"Personal"},
 payments:[]
};
let selectedSubMethod="bkash";
const $=id=>document.getElementById(id);
const translations={
 bn:{
  appTitle:"সেরা বিজনেস হাব",login:"লগইন / অ্যাকাউন্ট",logout:"লগআউট",dashboard:"ড্যাশবোর্ড",products:"পণ্য তালিকা",electronics:"ইলেকট্রনিক্স পণ্য",computer:"কম্পিউটার সার্ভিস",school:"স্কুল কলেজ",print:"কার্ড/ফটো প্রিন্ট",bkash:"বিকাশ এজেন্ট",nagad:"নগদ এজেন্ট",due:"বাকি খাতা",settings:"সেটিং",search:"অনুসন্ধান করুন",monthlyReport:"মাসিকের রিপোর্ট (PDF)",monthlySales:"মাসিক মোট বিক্রি",monthlyProfit:"মাসিক মোট লাভ",totalDue:"মোট বাকি",addNewItem:"নতুন আইটেম যোগ করুন",newProduct:"নতুন পণ্য",recentProducts:"সাম্প্রতিক পণ্য তালিকা",image:"ছবি",productName:"পণ্যের নাম",category:"ক্যাটাগরি",stock:"স্টক",buyPrice:"ক্রয়মূল্য",sellPrice:"বিক্রয়মূল্য",action:"অ্যাকশন",loginToView:"তথ্য দেখতে অনুগ্রহ করে লগইন করুন।",grandTotal:"সর্বমোট (Total)",addProduct:"পণ্য যোগ করুন",addService:"+ সার্ভিস যোগ করুন",customerService:"কাস্টমার/সার্ভিস",mobile:"মোবাইল নম্বর",serviceDetails:"সার্ভিসের বিবরণ",price:"মূল্য",save:"সেভ",addInfo:"+ তথ্য যোগ করুন",studentName:"শিক্ষার্থীর নাম",class:"শ্রেণি/ক্লাস",fee:"ফি",addOrder:"+ অর্ডার যোগ করুন",customerName:"কাস্টমারের নাম",orderType:"অর্ডারের ধরন (কার্ড/ফটো/প্রিন্ট)",quantity:"পরিমাণ",saveCustomerTransaction:"কাস্টমারের নম্বর / লেনদেন সংরক্ষণ",dueShort:"বাকি",paid:"পরিশোধ",dueAmount:"বাকি টাকা",note:"নোট",languageSettings:"ভাষা / Language",selectLanguage:"ভাষা নির্বাচন করুন",businessInfo:"ব্যবসার তথ্য",businessName:"ব্যবসার নাম",businessMobile:"ব্যবসার মোবাইল নম্বর",address:"ঠিকানা",saveSettings:"সেটিং সেভ করুন",phoneNumbers:"ফোন নম্বর",deleteAllTitle:"সব হিসাব ও ডাটা মুছুন",deleteAll:"সব ডাটা মুছুন",addNewProduct:"নতুন পণ্য যোগ করুন",productImage:"পণ্যের ছবি:",categoryExample:"ক্যাটাগরি (যেমন: ইলেকট্রনিক্স)",stockQuantity:"স্টক পরিমাণ",buyPriceCurrency:"ক্রয়মূল্য (৳)",sellPriceCurrency:"বিক্রয়মূল্য (৳)",add:"যোগ করুন",cancel:"বাতিল",sell:"বিক্রি",delete:"ডিলিট",addStock:"স্টক যোগ",noProducts:"কোনো পণ্য নেই।",noData:"কোনো তথ্য পাওয়া যায়নি।",noRecords:"কোনো তথ্য নেই।",noTransactions:"কোনো লেনদেন নেই।",name:"নাম",phone:"নম্বর",type:"ধরন",amount:"টাকা",status:"স্ট্যাটাস",date:"তারিখ",details:"বিবরণ",className:"শ্রেণি",orderQuantity:"পরিমাণ",deletePrompt:"ডাটা ডিলিট করবেন?",deleteProductPrompt:"পণ্যটি ডিলিট করতে চান?",stockPrompt:"কতটি স্টক যোগ করবেন?",stockEnded:"স্টক শেষ!",invalidStock:"সঠিক স্টক পরিমাণ লিখুন।",loginRequired:"এই অংশ ব্যবহার করতে আগে লগইন করুন!",loginFailed:"লগইন করা যায়নি: ",saveFailed:"ডাটা সেভ করতে সমস্যা হয়েছে: ",actionFailed:"কাজটি সম্পন্ন হয়নি: ",deleted:"পরিশোধিত",dueStatus:"বাকি",saveError:"সেভ করা যায়নি: ",bkashInfo:"এখানে নম্বর আলাদা করে সংরক্ষণ হবে। OTP verification ব্যবহার করতে Firebase Console-এ Phone Authentication চালু করতে হবে। এই ফর্ম নিজে থেকে bKash-এর আসল অ্যাকাউন্টের লেনদেন পড়বে না।",nagadInfo:"নম্বর ও লেনদেন আলাদাভাবে Firebase-এ সংরক্ষণ হবে। আসল Nagad account-এর transaction automatically পড়ার জন্য Nagad API/merchant access প্রয়োজন।",settingsPhoneHint:"bKash/Nagad নম্বর আপনার নিজের Firebase ডাটায় রাখা হবে। SMS OTP login/verification চালু করতে Firebase Authentication → Phone সেটিং করতে হবে।",deleteAllHint:"এই অ্যাকাউন্টের পণ্য, বিক্রি, লাভ, বাকি এবং অন্যান্য সংরক্ষিত হিসাব স্থায়ীভাবে মুছে যাবে। Gmail লগইন অ্যাকাউন্ট মুছবে না。",bkashNumber:"বিকাশ নম্বর",nagadNumber:"নগদ নম্বর",saveTransaction:"লেনদেন সেভ",bkashSummary:"বিকাশ হিসাব",nagadSummary:"নগদ হিসাব"
 },
 en:{
  appTitle:"Sera Business Hub",login:"Sign In / Account",logout:"Log out",dashboard:"Dashboard",products:"Product List",electronics:"Electronics Products",computer:"Computer Service",school:"School & College",print:"Card/Photo Printing",bkash:"bKash Agent",nagad:"Nagad Agent",due:"Due Ledger",settings:"Settings",search:"Search",monthlyReport:"Monthly Report (PDF)",monthlySales:"Total Monthly Sales",monthlyProfit:"Total Monthly Profit",totalDue:"Total Due",addNewItem:"Add New Item",newProduct:"New Product",recentProducts:"Recent Products",image:"Image",productName:"Product Name",category:"Category",stock:"Stock",buyPrice:"Buy Price",sellPrice:"Sell Price",action:"Action",loginToView:"Please log in to view data.",grandTotal:"Grand Total",addProduct:"Add Product",addService:"+ Add Service",customerService:"Customer/Service",mobile:"Mobile Number",serviceDetails:"Service Details",price:"Price",save:"Save",addInfo:"+ Add Information",studentName:"Student Name",class:"Class/Grade",fee:"Fee",addOrder:"+ Add Order",customerName:"Customer Name",orderType:"Order Type (Card/Photo/Print)",quantity:"Quantity",saveCustomerTransaction:"Save Customer Number / Transaction",dueShort:"Due",paid:"Paid",dueAmount:"Due Amount",note:"Note",languageSettings:"Language",selectLanguage:"Select language",businessInfo:"Business Information",businessName:"Business Name",businessMobile:"Business Phone Number",address:"Address",saveSettings:"Save Settings",phoneNumbers:"Phone Numbers",deleteAllTitle:"Delete All Records & Data",deleteAll:"Delete All Data",addNewProduct:"Add New Product",productImage:"Product Image:",categoryExample:"Category (e.g. Electronics)",stockQuantity:"Stock Quantity",buyPriceCurrency:"Buy Price (৳)",sellPriceCurrency:"Sell Price (৳)",add:"Add",cancel:"Cancel",sell:"Sell",delete:"Delete",addStock:"Add Stock",noProducts:"No products found.",noData:"No information found.",noRecords:"No records found.",noTransactions:"No transactions found.",name:"Name",phone:"Phone",type:"Type",amount:"Amount",status:"Status",date:"Date",details:"Details",className:"Class",orderQuantity:"Quantity",deletePrompt:"Delete this record?",deleteProductPrompt:"Delete this product?",stockPrompt:"How many units would you like to add?",stockEnded:"Out of stock!",invalidStock:"Enter a valid stock quantity.",loginRequired:"Please sign in first to use this feature.",loginFailed:"Could not sign in: ",saveFailed:"Could not save data: ",actionFailed:"Action failed: ",deleted:"Paid",dueStatus:"Due",saveError:"Could not save: ",bkashInfo:"This form stores the number separately. To use OTP verification, enable Phone Authentication in Firebase Console. This form does not read transactions from the actual bKash account.",nagadInfo:"Numbers and transactions are stored separately in Firebase. Reading transactions from the actual Nagad account requires Nagad API/merchant access.",settingsPhoneHint:"bKash/Nagad numbers are stored in your Firebase data. To enable SMS OTP login/verification, configure Firebase Authentication → Phone.",deleteAllHint:"This permanently deletes this account's products, sales, profit, dues, and other saved records. It does not delete the Gmail login account.",bkashNumber:"bKash Number",nagadNumber:"Nagad Number",saveTransaction:"Save Transaction",bkashSummary:"bKash Records",nagadSummary:"Nagad Records"
 }
};
Object.assign(translations.bn,{
 deleteAllHint:"এই অ্যাকাউন্টের পণ্য, বিক্রি, লাভ, বাকি এবং অন্যান্য সংরক্ষিত হিসাব স্থায়ীভাবে মুছে যাবে। Gmail লগইন অ্যাকাউন্ট মুছবে না।",
 noDues:"কোনো বাকি নেই।",settingsSaved:"সেটিং সফলভাবে সেভ হয়েছে।",deleteAllConfirm:"এই অ্যাকাউন্টের সব পণ্য, বিক্রি, লাভ, বাকি, স্কুলের ফর্ম, Word ফাইল এবং অন্যান্য সংরক্ষিত হিসাব স্থায়ীভাবে মুছে ফেলবেন? এই কাজটি আর ফিরিয়ে নেওয়া যাবে না।",
 deletingData:"ডাটা মুছে ফেলা হচ্ছে...",dataDeleted:"এই অ্যাকাউন্টের সব হিসাব ও ডাটা মুছে ফেলা হয়েছে।",deleteFailed:"সব ডাটা মুছতে সমস্যা হয়েছে। আবার চেষ্টা করুন।",deleteError:"ডাটা মুছতে সমস্যা হয়েছে: ",settingsSavedForUser:"লগইন করা ইউজারের ডাটা আলাদা Firebase account-এ সংরক্ষিত হচ্ছে।"
});
Object.assign(translations.en,{
 noDues:"No dues found.",settingsSaved:"Settings saved successfully.",deleteAllConfirm:"Permanently delete all products, sales, profit, dues, school forms, Word files, and other saved records for this account? This action cannot be undone.",
 deletingData:"Deleting data...",dataDeleted:"All records and data for this account have been deleted.",deleteFailed:"Could not delete all data. Please try again.",deleteError:"Could not delete data: ",settingsSavedForUser:"Data for the signed-in user is stored separately in Firebase."
});
Object.assign(translations.bn,{
 selectComputerService:"সার্ভিস নির্বাচন করুন",windowsInstall:"উইন্ডোজ ইন্সটল",softwareInstall:"সফটওয়্যার ইন্সটল",computerRepair:"কম্পিউটার মেরামত",hardwareUpgrade:"হার্ডওয়্যার / RAM / SSD আপগ্রেড",virusRemoval:"ভাইরাস পরিষ্কার",printerSetup:"প্রিন্টার সেটআপ",networkSetup:"নেটওয়ার্ক / ইন্টারনেট সেটআপ",dataRecovery:"ডাটা রিকভারি",typingPrinting:"টাইপিং / প্রিন্টিং",onlineApplication:"অনলাইন আবেদন",otherComputerService:"অন্যান্য"
});
Object.assign(translations.en,{
 selectComputerService:"Select a service",windowsInstall:"Windows Installation",softwareInstall:"Software Installation",computerRepair:"Computer Repair",hardwareUpgrade:"Hardware / RAM / SSD Upgrade",virusRemoval:"Virus Removal",printerSetup:"Printer Setup",networkSetup:"Network / Internet Setup",dataRecovery:"Data Recovery",typingPrinting:"Typing / Printing",onlineApplication:"Online Application",otherComputerService:"Other"
});
Object.assign(translations.bn,{
 documentPrint:"ডকুমেন্ট প্রিন্ট",documentPhotocopy:"ডকুমেন্ট ফটোকপি",idCardPhotocopy:"আইডি কার্ড ফটোকপি",colorPrint:"কালার",blackWhitePrint:"সাদা-কালো",nonPrint:"নন",pageCount:"পৃষ্ঠা সংখ্যা",totalPrice:"মোট মূল্য",printType:"রঙের ধরন",color:"কালার",bw:"সাদা-কালো",non:"নন",photoAllSizes:"ছবি প্রিন্ট — সব সাইজ",passportPhoto:"পাসপোর্ট সাইজ ছবি",photo3R:"৩R সাইজ ছবি",allPrint:"সব ধরনের প্রিন্ট"
});
Object.assign(translations.en,{
 documentPrint:"Document Printing",documentPhotocopy:"Document Photocopy",idCardPhotocopy:"ID Card Photocopy",colorPrint:"Color",blackWhitePrint:"Black and white",nonPrint:"Non-color",pageCount:"Number of pages",totalPrice:"Total price",printType:"Color type",color:"Color",bw:"Black and white",non:"Non-color",photoAllSizes:"Photo Printing — All Sizes",passportPhoto:"Passport Size Photo",photo3R:"3R Size Photo",allPrint:"All Print Services"
});
Object.assign(translations.bn,{
 studentInfo:"শিক্ষার্থীর তথ্য",schoolName:"স্কুল / কলেজের নাম",customQuestions:"নিজের প্রশ্ন যোগ করুন",questionName:"প্রশ্নের নাম",addQuestion:"প্রশ্ন যোগ করুন",wordDocument:"Word ফাইল প্রিন্ট হিসাব",pageRate:"প্রতি পৃষ্ঠার দাম",uploadSave:"আপলোড ও সেভ",fileName:"ফাইলের নাম",pages:"পৃষ্ঠা",total:"মোট",download:"ফাইল দেখুন",noDocuments:"কোনো Word ফাইল সেভ করা হয়নি।",uploading:"ফাইল আপলোড হচ্ছে...",fileSaved:"Word ফাইল সেভ হয়েছে।",fileError:"ফাইল আপলোড করা যায়নি: ",invalidWordFile:"শুধু .doc বা .docx ফাইল আপলোড করুন।",questionSaved:"প্রশ্ন যোগ হয়েছে।",removeQuestion:"প্রশ্ন মুছুন",question:"প্রশ্ন"
});
Object.assign(translations.en,{
 studentInfo:"Student Information",schoolName:"School / College Name",customQuestions:"Add Your Own Questions",questionName:"Question name",addQuestion:"Add Question",wordDocument:"Word File Printing",pageRate:"Price per page",uploadSave:"Upload and Save",fileName:"File name",pages:"Pages",total:"Total",download:"Open file",noDocuments:"No Word files saved.",uploading:"Uploading file...",fileSaved:"Word file saved.",fileError:"Could not upload file: ",invalidWordFile:"Upload only .doc or .docx files.",questionSaved:"Question added.",removeQuestion:"Remove question",question:"Question"
});
Object.assign(translations.bn,{savingFileDetails:"ফাইল আপলোড হয়েছে, হিসাব সেভ হচ্ছে..."});
Object.assign(translations.en,{savingFileDetails:"File uploaded, saving the record..."});
Object.assign(translations.bn,{storageBucketMissing:"Firebase Storage bucket পাওয়া যায়নি। Firebase Console-এ Storage চালু করে bucket-এর নাম app config-এর সাথে মিলিয়ে নিন।",uploadRetryExpired:"Storage আপলোডের retry limit শেষ হয়েছে। ইন্টারনেট ও Storage নিয়ম পরীক্ষা করে আবার চেষ্টা করুন।"});
Object.assign(translations.en,{storageBucketMissing:"Firebase Storage bucket was not found. Enable Storage in Firebase Console and make sure its name matches the app config.",uploadRetryExpired:"The Storage upload retry limit was reached. Check the internet connection and Storage rules, then try again."});
Object.assign(translations.bn,{
 appearanceSettings:"চেহারা",selectTheme:"থিম নির্বাচন করুন",lightMode:"লাইট মোড",darkMode:"ডার্ক মোড",nightMode:"নাইট মোড"
});
Object.assign(translations.en,{
 appearanceSettings:"Appearance",selectTheme:"Choose theme",lightMode:"Light mode",darkMode:"Dark mode",nightMode:"Night mode"
});
Object.assign(translations.bn,{
 businessManagement:"বিজনেস ম্যানেজমেন্ট",workspace:"ওয়ার্কস্পেস",secureWorkspace:"সুরক্ষিত ওয়ার্কস্পেস",today:"আজকের তারিখ",installApp:"অ্যাপ ইনস্টল",
 businessOverview:"বিজনেস ওভারভিউ",dashboardSubtitle:"আপনার ব্যবসার গুরুত্বপূর্ণ হিসাব, এক জায়গায়।",
 salesCaption:"বিক্রির সারসংক্ষেপ",profitCaption:"বিক্রি থেকে অর্জিত",dueCaption:"গ্রাহকের বকেয়া হিসাব",
 inventory:"ইনভেন্টরি",inventorySubtitle:"পণ্যের স্টক ও মূল্য এক নজরে দেখুন",
 inventoryHint:"আপনার পণ্যের স্টক ও মূল্য ব্যবস্থাপনা করুন",liveData:"লাইভ ডেটা"
});
Object.assign(translations.en,{
 businessManagement:"BUSINESS MANAGEMENT",workspace:"Workspace",secureWorkspace:"Secure workspace",today:"Today",installApp:"Install app",
 businessOverview:"BUSINESS OVERVIEW",dashboardSubtitle:"Your essential business numbers, all in one place.",
 salesCaption:"Sales summary",profitCaption:"Earned from sales",dueCaption:"Outstanding customer balance",
 inventory:"Inventory",inventorySubtitle:"Review your stock and pricing at a glance",
 inventoryHint:"Manage your product stock and pricing",liveData:"Live data"
});
Object.assign(translations.bn,{
 barcodeMenu:"বারকোড দাম",photoMenu:"পণ্যের ছবি",optionalBarcode:"বারকোড নম্বর (ঐচ্ছিক)",
 saveBarcode:"বারকোড সেট",barcodePrompt:"এই পণ্যের বারকোড নম্বর লিখুন:",
 barcodeRequired:"বারকোড নম্বর লিখুন।",barcodeDuplicate:"এই বারকোড অন্য পণ্যে ব্যবহৃত হয়েছে।",
 barcodeLocalFound:"আপনার পণ্য তালিকায় মিল পাওয়া গেছে।",
 barcodeNotInInventory:"আপনার পণ্য তালিকায় এই বারকোড নেই। দাম দেখতে পণ্যটি তালিকায় যোগ করে বারকোড সংরক্ষণ করুন।",
 savedSellPrice:"আপনার সংরক্ষিত বিক্রয়মূল্য",
 barcodeTitle:"বারকোড থেকে দাম খুঁজুন",barcodeDescription:"কোড স্ক্যান করে আপনার স্টক ও অনলাইনে পণ্যের দাম ও তথ্য দেখুন।",
 scanStart:"ক্যামেরা দিয়ে স্ক্যান",scanStop:"স্ক্যান বন্ধ",scanImage:"ছবি থেকে স্ক্যান",
 cameraHelp:"ক্যামেরা বা ছবি দিয়ে স্ক্যান করুন অথবা বারকোড নম্বর লিখুন।",
 barcodeLookupBtn:"দাম খুঁজুন",addToInventory:"পণ্য তালিকায় যোগ করুন",
 onlineSearching:"অনলাইন ডাটাবেসে পণ্যের তথ্য ও দাম খোঁজা হচ্ছে...",
 onlineProductFound:"অনলাইনে পণ্যের তথ্য পাওয়া গেছে।",
 onlineProductNotFound:"অনলাইন ডাটাবেসে এই বারকোডের সরাসরি তথ্য পাওয়া যায়নি; নিচের Google বাটনে খুঁজুন।",
 onlinePriceRange:"অনুমানিত দাম",imageScanning:"ছবি থেকে বারকোড পড়া হচ্ছে...",
 imageScanFailed:"ছবিতে কোনো বারকোড পাওয়া যায়নি। পরিষ্কার ছবি দিন অথবা নম্বর লিখুন।",
 barcodeInvalid:"সঠিক বারকোড নম্বর লিখুন।",
 cameraSecure:"ক্যামেরার জন্য HTTPS বা localhost-এ অ্যাপ খুলুন।",
 cameraUnsupported:"এই ব্রাউজারে স্বয়ংক্রিয় বারকোড স্ক্যান নেই। নম্বরটি লিখুন।",
 cameraNoFormats:"এই ব্রাউজারে সমর্থিত বারকোড ফরম্যাট নেই। নম্বরটি লিখুন।",
 cameraPermission:"ক্যামেরার অনুমতি দিন, তারপর আবার চেষ্টা করুন।",
 cameraNotFound:"কোনো ক্যামেরা পাওয়া যায়নি। বারকোড নম্বর লিখুন।",
 cameraError:"ক্যামেরা চালু হয়নি: ",cameraSearching:"বারকোড খোঁজা হচ্ছে...",
 cameraStopped:"স্ক্যান বন্ধ হয়েছে।",cameraResult:"বারকোড পাওয়া গেছে। নিচে ফলাফল দেখুন।",
 scanFailed:"বারকোড স্ক্যান করা যায়নি: ",barcodePlaceholder:"বারকোড নম্বর লিখুন",
 googlePriceSearch:"Google-এ দাম খুঁজুন",googleShopping:"Google Shopping",
 googleImages:"Google Images-এ ছবি দেখুন",googleProductDetails:"Google-এ পণ্যের তথ্য দেখুন",
 codeLabel:"বারকোড:",priceDisclaimer:"Google-এর ফলাফল অঞ্চল ও পণ্যভেদে ভিন্ন হতে পারে; দাম নিশ্চিত নয়।",
 photoTitle:"অনলাইনে পণ্যের ছবি",photoDescription:"বারকোড নম্বর দিয়ে Google Images-এ পণ্যের ছবি খুঁজুন।",
 photoSearch:"পণ্যের ছবি খুঁজুন",photoFromScanHint:"বারকোড স্ক্যান পেজে স্ক্যান করা নম্বর এখানে স্বয়ংক্রিয়ভাবে আসবে।"
});
Object.assign(translations.en,{
 barcodeMenu:"Barcode price",photoMenu:"Product photos",optionalBarcode:"Barcode number (optional)",
 saveBarcode:"Set barcode",barcodePrompt:"Enter the barcode number for this product:",
 barcodeRequired:"Enter a barcode number.",barcodeDuplicate:"This barcode is already assigned to another product.",
 barcodeLocalFound:"A match was found in your product list.",
 barcodeNotInInventory:"This barcode is not in your product list. Add the product and save its barcode to see your price.",
 savedSellPrice:"Your saved selling price",
 barcodeTitle:"Find a price by barcode",barcodeDescription:"Scan a code to check your inventory and online product prices.",
 scanStart:"Scan with camera",scanStop:"Stop scanning",scanImage:"Scan from image",
 cameraHelp:"Scan using your camera or an image, or enter the barcode number.",
 barcodeLookupBtn:"Find Price",addToInventory:"Add to Inventory",
 onlineSearching:"Searching online product database for details and price...",
 onlineProductFound:"Product details found online.",
 onlineProductNotFound:"No direct match in the online database; try the Google links below.",
 onlinePriceRange:"Estimated price",imageScanning:"Reading barcode from image...",
 imageScanFailed:"No barcode detected in that image. Try a clearer photo or enter the code.",
 barcodeInvalid:"Enter a valid barcode number.",
 cameraSecure:"Open the app on HTTPS or localhost to use the camera.",
 cameraUnsupported:"Automatic barcode scanning is not supported in this browser. Enter the code instead.",
 cameraNoFormats:"This browser has no supported barcode formats. Enter the code instead.",
 cameraPermission:"Allow camera access, then try again.",
 cameraNotFound:"No camera was found. Enter the barcode number instead.",
 cameraError:"Could not start the camera: ",cameraSearching:"Looking for a barcode...",
 cameraStopped:"Scanning stopped.",cameraResult:"Barcode detected. Results are shown below.",
 scanFailed:"Could not scan the barcode: ",barcodePlaceholder:"Enter barcode number",
 googlePriceSearch:"Find price on Google",googleShopping:"Google Shopping",
 googleImages:"View photos on Google Images",googleProductDetails:"View product details on Google",
 codeLabel:"Barcode:",priceDisclaimer:"Google results vary by region and product; prices are not guaranteed.",
 photoTitle:"Product photos online",photoDescription:"Search Google Images for a product using its barcode.",
 photoSearch:"Find product photos",photoFromScanHint:"A code scanned on the barcode page will appear here automatically."
});
Object.assign(translations.bn,{
 onlineProductsMenu:"অনলাইন পণ্য",onlineCatalogTitle:"জেলা অনুযায়ী অনলাইন পণ্য",onlineCatalogDescription:"জেলা বেছে সেই এলাকার প্রকাশিত পণ্যের তালিকা দেখুন।",
 onlineSettingsTitle:"অনলাইন পণ্য তালিকা",onlinePublishToggle:"আমার পণ্য অনলাইনে দেখান",
 onlinePublishHint:"চালু করলে সবাই নির্বাচিত জেলার তালিকায় আপনার পণ্যের নাম, ছবি, দাম ও স্টক দেখতে পারবে।",
 selectBusinessDistrict:"আপনার ব্যবসার জেলা",selectDistrict:"জেলা নির্বাচন করুন",onlineChooseDistrict:"পণ্য দেখতে একটি জেলা নির্বাচন করুন।",
 onlineLoading:"পণ্য তালিকা লোড হচ্ছে...",onlineNoProducts:"এই জেলার কোনো অনলাইন পণ্য নেই।",
 onlineLoadError:"অনলাইন পণ্য লোড করা যায়নি: ",onlineFoundProducts:"পণ্য পাওয়া গেছে: {count}",
 onlinePublishError:"পণ্য অনলাইনে প্রকাশ করা যায়নি: ",
 onlineSettingsError:"সেটিং সেভ করা যায়নি: ",onlineSettingsLoadError:"অনলাইন সেটিং লোড করা যায়নি: ",
 onlineProductsPublished:"পণ্য অনলাইনে প্রকাশিত হয়েছে।",onlineProductsUnpublished:"পণ্য অনলাইন তালিকা থেকে সরানো হয়েছে।",
 onlineCatalogHint:"শুধু প্রকাশিত পণ্যের নাম, ছবি, বিক্রয়মূল্য ও স্টক দেখানো হয়।"
});
Object.assign(translations.en,{
 onlineProductsMenu:"Online products",onlineCatalogTitle:"Online products by district",onlineCatalogDescription:"Choose a district to see products published for that area.",
 onlineSettingsTitle:"Online product listing",onlinePublishToggle:"Show my products online",
 onlinePublishHint:"When enabled, anyone can see your product names, photos, prices, and stock in the selected district's list.",
 selectBusinessDistrict:"Your business district",selectDistrict:"Select a district",onlineChooseDistrict:"Choose a district to view products.",
 onlineLoading:"Loading products...",onlineNoProducts:"No online products are listed for this district.",
 onlineLoadError:"Could not load online products: ",onlineFoundProducts:"Products found: {count}",
 onlinePublishError:"Could not publish products online: ",
 onlineSettingsError:"Could not save settings: ",onlineSettingsLoadError:"Could not load online settings: ",
 onlineProductsPublished:"Products are now listed online.",onlineProductsUnpublished:"Products were removed from the online list.",
 onlineCatalogHint:"Only published product names, photos, selling prices, and stock are shown."
});
Object.assign(translations.bn,{
 pdfTitle:"সেরা বিজনেস হাব - মাসিক বিক্রয় রিপোর্ট",
 pdfUser:"ব্যবহারকারী",
 pdfDate:"রিপোর্টের তারিখ",
 pdfBusiness:"ব্যবসার নাম",
 pdfTotalSales:"মোট বিক্রির পরিমাণ",
 pdfTotalProfit:"মোট লাভের পরিমাণ",
 pdfNoSales:"কোনো বিক্রির তথ্য পাওয়া যায়নি।",
 pdfPage:"পৃষ্ঠা",
 pdfError:"রিপোর্ট তৈরি করা যায়নি: "
});
Object.assign(translations.en,{
 pdfTitle:"Sera Business Hub - Monthly Sales Report",
 pdfUser:"User Name",
 pdfDate:"Report Date",
 pdfBusiness:"Business Name",
 pdfTotalSales:"Total Sales Amount",
 pdfTotalProfit:"Total Profit Amount",
 pdfNoSales:"No sales records found.",
 pdfPage:"Page",
 pdfError:"Could not generate PDF report: "
});
Object.assign(translations.bn,{
 cloudStorageMenu:"ক্লাউড স্টোরেজ",cloudTitle:"ক্লাউড স্টোরেজ",cloudSubtitle:"নিরাপদ ফাইল আপলোড, ফোল্ডার, প্রিভিউ এবং ৭ দিনের শেয়ার লিংক।",
 cloudOpenStandalone:"আলাদা উইন্ডো",cloudQuotaLabel:"মোট স্টোরেজ কোটা: ১০ GB",cloudDropTitle:"ফাইল নির্বাচন করুন বা এখানে টেনে আনুন",
 cloudDropHint:"প্রতি ফাইল সর্বোচ্চ ৫০ MB (ছবি, ভিডিও, PDF, ডকুমেন্ট)।",cloudUpload:"আপলোড",cloudFolderPlaceholder:"নতুন ফোল্ডারের নাম",
 cloudNewFolder:"নতুন ফোল্ডার",cloudSearchPlaceholder:"ফাইল বা ফোল্ডার খুঁজুন...",cloudHome:"মূল ফোল্ডার",cloudRefresh:"রিফ্রেশ",
 cloudClose:"বন্ধ করুন",cloudEmptyFolder:"এই ফোল্ডার খালি।",cloudSelectFile:"আগে ফাইল নির্বাচন করুন।",
 cloudUploading:"আপলোড হচ্ছে: ",cloudUploadDone:"আপলোড সম্পন্ন হয়েছে।",cloudMaxSize:"সর্বোচ্চ ৫০ MB ফাইল আপলোড করা যাবে।",
 cloudPreview:"প্রিভিউ",cloudDownload:"ডাউনলোড",cloudShare:"শেয়ার",cloudFolder:"ফোল্ডার",cloudOpen:"খুলুন",
 cloudShareCopied:"৭ দিনের শেয়ার লিংক তৈরি হয়েছে: ",cloudDeleteConfirm:"স্থায়ীভাবে মুছে ফেলবেন?",cloudNoPreview:"এই ফাইলের প্রিভিউ নেই; ডাউনলোড ব্যবহার করুন।",
 cloudLocalWorkspace:"লোকাল ওয়ার্কস্পেস (ক্লাউড স্টোরেজ)"
});
Object.assign(translations.en,{
 cloudStorageMenu:"Cloud Storage",cloudTitle:"Cloud Storage",cloudSubtitle:"Secure file uploads, folders, previews, and 7-day share links.",
 cloudOpenStandalone:"Standalone view",cloudQuotaLabel:"Total storage quota: 10 GB",cloudDropTitle:"Choose files or drag and drop here",
 cloudDropHint:"Up to 50 MB per file (images, videos, PDF, documents).",cloudUpload:"Upload",cloudFolderPlaceholder:"New folder name",
 cloudNewFolder:"New Folder",cloudSearchPlaceholder:"Search files or folders...",cloudHome:"My Drive",cloudRefresh:"Refresh",
 cloudClose:"Close",cloudEmptyFolder:"This folder is empty.",cloudSelectFile:"Please choose a file first.",
 cloudUploading:"Uploading: ",cloudUploadDone:"Upload complete.",cloudMaxSize:"Maximum file size is 50 MB.",
 cloudPreview:"Preview",cloudDownload:"Download",cloudShare:"Share",cloudFolder:"Folder",cloudOpen:"Open",
 cloudShareCopied:"7-day share link created: ",cloudDeleteConfirm:"Permanently delete this item?",cloudNoPreview:"Preview is unavailable for this file; use Download instead.",
 cloudLocalWorkspace:"Local Workspace (Cloud Storage)"
});
Object.assign(translations.bn,{
 aiAgentMenu:"AI Agent (Jarvis)",jarvisTitle:"AI Agent — Jarvis",
 jarvisSubtitle:"Google AI Studio (Gemini)-এর মাধ্যমে ব্যবসার সব কাজ এক জায়গায় পরিচালনা করুন।",
 jarvisSearchOn:"ওয়েব সার্চ চালু",jarvisSearchOff:"ওয়েব সার্চ বন্ধ",jarvisMemoryBtn:"মেমোরি",
 jarvisMemoryTitle:"Jarvis দীর্ঘমেয়াদী মেমোরি",
 jarvisMemoryHint:"আপনার গুরুত্বপূর্ণ ব্যবসার নিয়ম, পছন্দ বা রিমাইন্ডার এখানে সেভ করলে Jarvis সবসময় মনে রাখবে।",
 jarvisMemNotes:"নোট",jarvisMemProjects:"প্রজেক্ট",jarvisMemPrefs:"পছন্দ",jarvisMemReminders:"রিমাইন্ডার",
 jarvisMemoryPlaceholder:"যেমন: আমার দোকানের নাম সেরা এন্টারপ্রাইজ...",jarvisMemorySave:"মেমোরি সেভ",
 jarvisMemoryEmpty:"এখনো কোনো মেমোরি সেভ করা হয়নি।",
 jarvisFileTooLarge:"সর্বোচ্চ ৬ MB পর্যন্ত ফাইল সংযুক্ত করা যাবে।",
 jarvisSources:"তথ্যসূত্র",
 jarvisVoiceOff:"ভয়েস বন্ধ",jarvisVoiceOn:"ভয়েস চালু",jarvisClear:"চ্যাট মুছুন",
 jarvisChipData:"ব্যবসার সারসংক্ষেপ",jarvisChipStock:"কম স্টক ও প্ল্যান",
 jarvisChipWallet:"বিকাশ ও নগদ অডিট",jarvisChipDue:"বাকি তাগাদা মেসেজ",
 jarvisChipFile:"রসিদ / ফাইল বিশ্লেষণ",jarvisChipSearch:"লাইভ ওয়েব সার্চ",
 jarvisPlaceholder:"Jarvis-কে বলুন বা ছবি/ফাইল সংযুক্ত করুন (যেমন: বিক্রি, বাকি, বিকাশ বা সার্চ)...",
 jarvisSend:"পাঠান",jarvisThinking:"Jarvis চিন্তা করছে...",jarvisCopy:"কপি",jarvisCopied:"কপি হয়েছে",
 jarvisWelcome:"হ্যালো! আমি JARVIS — আপনার ব্যবসার স্মার্ট AI কো-পাইলট। এখন আমি আপনার ইনভেন্টরি, বিক্রি, বিকাশ/নগদ হিসাব, বাকি খাতা ও সেটিংস সরাসরি পরিচালনা করতে পারি, পাশাপাশি রসিদ/ছবি/PDF বিশ্লেষণ, লাইভ ওয়েব সার্চ এবং আপনার দীর্ঘমেয়াদী মেমোরি মনে রাখতে পারি।",
 jarvisPromptData:"আমার বর্তমান ব্যবসা, স্টক, বিক্রি, লাভ, বিকাশ/নগদ ও বাকি হিসাবের পরিষ্কার বিশ্লেষণ এবং আজকের করণীয় বলো।",
 jarvisPromptStock:"আমার দোকানে কোন কোন পণ্যের স্টক কম আছে তা দেখো এবং রিস্টক ও বিক্রির সহজ প্ল্যান তৈরি করে দাও।",
 jarvisPromptWallet:"আমার বর্তমান বিকাশ ও নগদ এজেন্ট হিসাব ও পেমেন্টগুলোর অডিট করে করণীয় পরামর্শ দাও।",
 jarvisPromptDue:"বাকি খাতার গ্রাহকদের পাঠানোর জন্য ভদ্র ও পেশাদার বাংলা তাগাদা মেসেজের টেমপ্লেট লিখে দাও।",
 jarvisPromptFile:"সংযুক্ত ফাইল বা রসিদটি বিশ্লেষণ করো (অথবা ফাইল না থাকলে কী কী ফাইল আমি তোমাকে দিতে পারি তা বলো)।",
 jarvisPromptSearch:"বাংলাদেশে ছোট ইলেকট্রনিক্স ও কম্পিউটার দোকানের বিক্রি ও কাস্টমার বাড়ানোর আধুনিক কার্যকর উপায় খুঁজো।",
 jarvisLiveProducts:"পণ্য",jarvisLiveSales:"বিক্রি",jarvisLiveDue:"বাকি",jarvisLiveBkash:"বিকাশ ব্যালেন্স",jarvisLiveNagad:"নগদ ব্যালেন্স",
 confirmAction:"নিশ্চিত করুন",dialogConfirmTitle:"নিশ্চিত করুন",dialogPromptTitle:"তথ্য দিন",
 jarvisVoiceUnsupported:"এই ব্রাউজারে ভয়েস ইনপুট সমর্থিত নয়।",jarvisYou:"আপনি"
});
Object.assign(translations.en,{
 aiAgentMenu:"AI Agent (Jarvis)",jarvisTitle:"AI Agent — Jarvis",
 jarvisSubtitle:"Powered by Google AI Studio (Gemini) — all-in-one business co-pilot.",
 jarvisSearchOn:"Web Search On",jarvisSearchOff:"Web Search Off",jarvisMemoryBtn:"Memory",
 jarvisMemoryTitle:"Jarvis Long-Term Memory",
 jarvisMemoryHint:"Save key business rules, preferences, or reminders here so Jarvis always remembers them.",
 jarvisMemNotes:"Notes",jarvisMemProjects:"Projects",jarvisMemPrefs:"Preferences",jarvisMemReminders:"Reminders",
 jarvisMemoryPlaceholder:"e.g. My shop name is Sera Enterprise...",jarvisMemorySave:"Save Memory",
 jarvisMemoryEmpty:"No saved memories yet.",
 jarvisFileTooLarge:"Please choose a file up to 6 MB.",
 jarvisSources:"Sources",
 jarvisVoiceOff:"Voice Off",jarvisVoiceOn:"Voice On",jarvisClear:"Clear Chat",
 jarvisChipData:"Business Summary",jarvisChipStock:"Low Stock & Plan",
 jarvisChipWallet:"bKash & Nagad Audit",jarvisChipDue:"Due Reminder Draft",
 jarvisChipFile:"Receipt / File Scan",jarvisChipSearch:"Live Web Search",
 jarvisPlaceholder:"Ask Jarvis or attach a file/photo (sales, dues, bKash, or search)...",
 jarvisSend:"Send",jarvisThinking:"Jarvis is thinking...",jarvisCopy:"Copy",jarvisCopied:"Copied",
 jarvisWelcome:"Hello! I am JARVIS — your flagship AI Co-Pilot in Sera Business Hub. I can directly control inventory, sales, bKash/Nagad ledgers, due accounts, and settings, analyze attached receipts/images/PDFs, run live Google searches, and remember your long-term notes.",
 jarvisPromptData:"Analyze my current business inventory, sales, profit, bKash/Nagad balances, and due ledger, and suggest next actions.",
 jarvisPromptStock:"Check which products are low on stock and suggest a practical restocking and sales priority plan.",
 jarvisPromptWallet:"Audit my current bKash and Nagad agent numbers and recommend cash-flow improvements.",
 jarvisPromptDue:"Write polite and professional customer due reminder messages I can send via SMS or WhatsApp.",
 jarvisPromptFile:"Analyze my attached receipt or file if present, or summarize what insights you can extract from files and photos.",
 jarvisPromptSearch:"Search for practical digital marketing and customer retention tips for small electronics and computer shops.",
 jarvisLiveProducts:"Products",jarvisLiveSales:"Sales",jarvisLiveDue:"Due",jarvisLiveBkash:"bKash Bal",jarvisLiveNagad:"Nagad Bal",
 confirmAction:"Confirm",dialogConfirmTitle:"Confirm Action",dialogPromptTitle:"Enter Details",
 jarvisVoiceUnsupported:"Voice input is not supported in this browser.",jarvisYou:"You"
});
Object.assign(translations.bn,{
 paymentMethod:"পেমেন্ট মেথড",payCash:"নগদ (Cash)",payBkash:"বিকাশ (bKash)",payNagad:"নগদ (Nagad)",payDue:"বাকি (Due)",
 cashSales:"নগদ বিক্রি (Cash)",bkashSales:"বিকাশ পেমেন্ট (bKash)",nagadSales:"নগদ পেমেন্ট (Nagad)",
 sellModalTitle:"বিক্রি ও পেমেন্ট মেথড",confirmSale:"বিক্রি সম্পন্ন করুন",
 customerWalletPhone:"কাস্টমারের বিকাশ/নগদ নম্বর (ঐচ্ছিক)",trxIdPlaceholder:"Transaction ID / TrxID (ঐচ্ছিক)",
 copyNumber:"কপি",copiedNumber:"কপি হয়েছে",
 paymentMethodsTitle:"পেমেন্ট মেথড (bKash ও Nagad)",shopBkashNumber:"দোকানের বিকাশ নম্বর",shopNagadNumber:"দোকানের নগদ নম্বর",
 accountPersonal:"পার্সোনাল (Personal)",accountMerchant:"মার্চেন্ট (Merchant)",accountAgent:"এজেন্ট (Agent)",
 noPaymentNumberSet:"সেটিং থেকে দোকানের বিকাশ/নগদ নম্বর সেট করা হয়নি",shopPaymentLabel:"দোকানের নম্বর",
 pdfPaymentMethod:"পেমেন্ট",markPaid:"পরিশোধ",dueNameRequired:"বাকি বিক্রির জন্য কাস্টমারের নাম লিখুন।",invalidSellQty:"সঠিক পরিমাণ লিখুন (স্টকের বেশি নয়)।"
});
Object.assign(translations.en,{
 paymentMethod:"Payment Method",payCash:"Cash",payBkash:"bKash",payNagad:"Nagad",payDue:"Due",
 cashSales:"Cash Sales",bkashSales:"bKash Payments",nagadSales:"Nagad Payments",
 sellModalTitle:"Sell & Payment Method",confirmSale:"Confirm Sale",
 customerWalletPhone:"Customer bKash/Nagad number (optional)",trxIdPlaceholder:"Transaction ID / TrxID (optional)",
 copyNumber:"Copy",copiedNumber:"Copied",
 paymentMethodsTitle:"Payment Methods (bKash & Nagad)",shopBkashNumber:"Shop bKash Number",shopNagadNumber:"Shop Nagad Number",
 accountPersonal:"Personal",accountMerchant:"Merchant",accountAgent:"Agent",
 noPaymentNumberSet:"No shop payment number configured in Settings",shopPaymentLabel:"Shop Number",
 pdfPaymentMethod:"Payment",markPaid:"Mark Paid",dueNameRequired:"Enter customer name for due sale.",invalidSellQty:"Enter a valid quantity within available stock."
});
Object.assign(translations.bn,{
 adminMenu:"অ্যাডমিন প্যানেল",adminTitle:"অ্যাডমিন প্যানেল",
 adminSubtitle:"ওয়েবসাইটের নোটিশ, ফিচার কন্ট্রোল, ফাইল মডারেশন ও ব্যবসার সারসংক্ষেপ পরিচালনা করুন।",
 adminLock:"লক করুন",adminSetupTitle:"প্রথমবার অ্যাডমিন সেটআপ",
 adminSetupHint:"আপনার ওয়েবসাইটের অ্যাডমিন প্যানেল সুরক্ষিত রাখতে প্রথমবার একটি পাসকোড সেট করুন।",
 adminLoginTitle:"অ্যাডমিন অ্যাক্সেস যাচাই",adminLoginHint:"অ্যাডমিন প্যানেল খুলতে আপনার অ্যাডমিন পাসকোড দিন।",
 adminSetupPlaceholder:"নতুন অ্যাডমিন পাসকোড (কমপক্ষে ৬ অক্ষর)",adminSetupConfirmPlaceholder:"পাসকোড নিশ্চিত করুন",
 adminSetupBtn:"অ্যাডমিন পাসকোড সেট ও চালু করুন",adminPassPlaceholder:"অ্যাডমিন পাসকোড লিখুন",
 adminLoginBtn:"প্যানেল খুলুন",adminGoogleUnlock:"Google অ্যাডমিন অ্যাকাউন্ট দিয়ে খুলুন",
 adminPassMismatch:"দুটি পাসকোড মেলেনি।",adminPassTooShort:"পাসকোড কমপক্ষে ৬ অক্ষরের হতে হবে।",
 adminTotalUsers:"ক্লাউড ইউজার",adminCloudUsage:"স্টোরেজ ব্যবহার",
 adminActiveShares:"শেয়ার লিংক",adminServicesStatus:"সার্ভার ও AI অবস্থা",
 adminSiteControls:"সাইট কন্ট্রোল ও নোটিশ",adminNoticeToggle:"সাইটে নোটিশ ব্যানার দেখান",
 adminNoticePlaceholder:"যেমন: আজ রাত ১০টায় দোকান বন্ধ থাকবে...",
 adminToneInfo:"তথ্য (Info)",adminToneSuccess:"সুখবর (Success)",adminToneWarning:"সতর্কতা (Warning)",
 adminMaintenanceToggle:"মেইনটেন্যান্স নোটিশ চালু করুন",adminMaintenancePlaceholder:"মেইনটেন্যান্স বার্তা (ঐচ্ছিক)",
 adminMaintenanceDefault:"সিস্টেম আপডেট / মেইনটেন্যান্স কাজ চলছে।",
 adminToggleCloud:"ক্লাউড ফাইল আপলোড চালু",adminToggleAi:"Jarvis AI চালু",adminToggleOnline:"অনলাইন পণ্য তালিকা চালু",
 adminSupportPhone:"হেল্পলাইন / সাপোর্ট ফোন",adminSupportEmail:"সাপোর্ট ইমেইল",
 adminSaveSite:"সেটিং সেভ করুন",adminSettingsSaved:"সাইট কন্ট্রোল সফলভাবে সেভ হয়েছে।",
 adminBusinessOverview:"ব্যবসার সারসংক্ষেপ ও ব্যাকআপ",adminLowStock:"কম স্টক সতর্কতা (≤ ৫টি)",
 adminNoLowStock:"সব পণ্যের স্টক পর্যাপ্ত আছে।",adminExportBackup:"JSON ব্যাকআপ ডাউনলোড",adminExportZip:"সম্পূর্ণ প্রজেক্ট ZIP ডাউনলোড",
 adminChangePassTitle:"অ্যাডমিন পাসকোড পরিবর্তন",adminChangePassBtn:"আপডেট",
 adminPassUpdated:"অ্যাডমিন পাসকোড আপডেট হয়েছে।",
 adminCloudModeration:"ক্লাউড স্টোরেজ ও ফাইল মডারেশন",adminAllFiles:"আপলোডকৃত ফাইলসমূহ",
 adminShareLinks:"সক্রিয় শেয়ার লিংক",adminAuditTitle:"অ্যাডমিন অ্যাক্টিভিটি লগ",
 adminDeleteFileConfirm:"ফাইলটি স্থায়ীভাবে মুছে ফেলবেন?",adminRevokeShareConfirm:"শেয়ার লিংকটি বাতিল করবেন?",
 adminRevokeBtn:"বাতিল",adminNoShares:"কোনো সক্রিয় শেয়ার লিংক নেই।",adminNoLogs:"কোনো অ্যাক্টিভিটি লগ নেই।",
 adminOwnerCol:"মালিক (UID)",adminSizeCol:"সাইজ",adminActionCol:"অ্যাকশন",adminExpiryCol:"মেয়াদ",adminDetailsCol:"বিবরণ",
 adminActive:"চালু",adminDisabled:"বন্ধ",adminCloudUsersCount:"ইউজার",adminFilesLabel:"ফাইল"
});
Object.assign(translations.en,{
 adminMenu:"Admin Panel",adminTitle:"Admin Panel",
 adminSubtitle:"Manage site notices, feature controls, cloud moderation, and live business overview.",
 adminLock:"Lock Panel",adminSetupTitle:"Initial Admin Setup",
 adminSetupHint:"Set an initial admin passcode to protect and activate your website admin panel.",
 adminLoginTitle:"Verify Admin Access",adminLoginHint:"Enter your admin passcode to unlock the Admin Panel.",
 adminSetupPlaceholder:"New admin passcode (min 6 chars)",adminSetupConfirmPlaceholder:"Confirm passcode",
 adminSetupBtn:"Set & Activate Admin Passcode",adminPassPlaceholder:"Enter admin passcode",
 adminLoginBtn:"Unlock Panel",adminGoogleUnlock:"Unlock with Admin Google Account",
 adminPassMismatch:"Passcodes do not match.",adminPassTooShort:"Passcode must be at least 6 characters.",
 adminTotalUsers:"Cloud Users",adminCloudUsage:"Storage Used",
 adminActiveShares:"Share Links",adminServicesStatus:"Server & AI Status",
 adminSiteControls:"Site Controls & Notices",adminNoticeToggle:"Show announcement banner on site",
 adminNoticePlaceholder:"e.g. Shop closes at 10 PM tonight...",
 adminToneInfo:"Info",adminToneSuccess:"Success",adminToneWarning:"Warning",
 adminMaintenanceToggle:"Enable maintenance banner",adminMaintenancePlaceholder:"Maintenance message (optional)",
 adminMaintenanceDefault:"Scheduled maintenance is currently in progress.",
 adminToggleCloud:"Enable Cloud Storage uploads",adminToggleAi:"Enable Jarvis AI",adminToggleOnline:"Enable Online Product Catalog",
 adminSupportPhone:"Support / Helpline Phone",adminSupportEmail:"Support Email",
 adminSaveSite:"Save Controls",adminSettingsSaved:"Site controls saved successfully.",
 adminBusinessOverview:"Business Snapshot & Backup",adminLowStock:"Low Stock Alerts (≤ 5 units)",
 adminNoLowStock:"All products have healthy stock.",adminExportBackup:"Download JSON Backup",adminExportZip:"Download Complete Project ZIP",
 adminChangePassTitle:"Change Admin Passcode",adminChangePassBtn:"Update",
 adminPassUpdated:"Admin passcode updated.",
 adminCloudModeration:"Cloud Storage & File Moderation",adminAllFiles:"Uploaded Files",
 adminShareLinks:"Active Share Links",adminAuditTitle:"Admin Activity Log",
 adminDeleteFileConfirm:"Permanently delete this file?",adminRevokeShareConfirm:"Revoke this share link?",
 adminRevokeBtn:"Revoke",adminNoShares:"No active share links.",adminNoLogs:"No activity logs yet.",
 adminOwnerCol:"Owner (UID)",adminSizeCol:"Size",adminActionCol:"Action",adminExpiryCol:"Expires",adminDetailsCol:"Details",
 adminActive:"Active",adminDisabled:"Disabled",adminCloudUsersCount:"Users",adminFilesLabel:"Files"
});
Object.assign(translations.bn,{
 authHelpTitle:"Gmail লগইন সহায়তা",copyDomain:"ডোমেইন কপি",copiedDomain:"ডোমেইন কপি হয়েছে",
 openFirebaseConsole:"Firebase Console খুলুন",retryLogin:"আবার লগইন",redirectLogin:"রিডাইরেক্ট লগইন",
 loggingIn:"লগইন হচ্ছে...",viewAuthFix:"সমাধান দেখুন",
 authErrDomain:"এই ওয়েব ডোমেইনটি Firebase Authentication-এ অনুমোদিত নয়। নিচের ডোমেইনটি Firebase Console-এ যোগ করলে Gmail লগইন সাথে সাথে কাজ করবে:",
 authStep1:"নিচের 'ডোমেইন কপি' বাটনে ক্লিক করে ঠিকানা কপি করুন।",
 authStep2:"'Firebase Console খুলুন' থেকে Authentication → Settings → Authorized domains-এ যান।",
 authStep3:"Add domain চাপুন, ডোমেইনটি পেস্ট করে Save করুন এবং আবার 'আবার লগইন' চাপুন।",
 authErrPopupBlocked:"ব্রাউজার পপআপ ব্লক করেছে। পপআপ অনুমতি দিন অথবা নিচের 'রিডাইরেক্ট লগইন' ব্যবহার করুন (ইন-ফ্রেম প্রিভিউ হলে নতুন ট্যাবে ওপেন করুন)।",
 authErrClosed:"লগইন উইন্ডো বন্ধ করা হয়েছিল। আবার চেষ্টা করুন।",
 authErrProviderDisabled:"Firebase Console → Authentication → Sign-in method থেকে Google Provider চালু (Enable) করুন।",
 authErrNetwork:"ইন্টারনেট সংযোগ বা ব্রাউজার কুকি ব্লকার পরীক্ষা করে আবার চেষ্টা করুন।",
 authErrNoKey:"Firebase কনফিগার করা নেই (সার্ভারে FIREBASE_API_KEY যোগ করুন)।",
 adminSignInGoogle:"অ্যাডমিন Gmail দিয়ে লগইন করুন",
 adminSwitchGoogle:"অন্য Gmail দিয়ে লগইন করুন",
 adminNeedGmailHint:"দ্রুত খুলতে আগে অ্যাডমিন Gmail দিয়ে লগইন করুন:",
 adminWrongGmailHint:"বর্তমানে লগইন আছে: {current}। অ্যাডমিন ইমেইল হলো: {expected}।",
 authModalTitle:"অ্যাকাউন্ট লগইন",
 authModalSubtitle:"আপনার ইমেইল বা মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করুন অথবা নতুন অ্যাকাউন্ট তৈরি করুন।",
 loginGoogleOption:"Google (Gmail) দিয়ে লগইন",
 orDivider:"অথবা",authTabLogin:"লগইন",authTabRegister:"নতুন অ্যাকাউন্ট",
 authIdentifierPlaceholder:"ইমেইল বা মোবাইল নম্বর",authPasswordPlaceholder:"পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)",
 authNamePlaceholder:"আপনার নাম / দোকানের নাম",authNewPasswordPlaceholder:"নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)",
 authLoginSubmit:"লগইন করুন",authRegisterSubmit:"অ্যাকাউন্ট তৈরি ও লগইন",
 authWorkspaceWelcome:"সফলভাবে লগইন হয়েছে"
});
Object.assign(translations.en,{
 authHelpTitle:"Gmail Sign-In Help",copyDomain:"Copy Domain",copiedDomain:"Domain copied",
 openFirebaseConsole:"Open Firebase Console",retryLogin:"Retry Sign-In",redirectLogin:"Redirect Sign-In",
 loggingIn:"Signing in...",viewAuthFix:"View Fix",
 authErrDomain:"This domain is not authorized in Firebase Authentication yet. Add the domain below in Firebase Console to enable Gmail sign-in:",
 authErrPopupBlocked:"Your browser blocked the sign-in popup. Allow popups or use Redirect Sign-In (if inside a preview frame, open the app in a new tab).",
 authStep1:"Click 'Copy Domain' below to copy this hostname.",
 authStep2:"Click 'Open Firebase Console' → Authentication → Settings → Authorized domains.",
 authStep3:"Click Add domain, paste the hostname, Save, and then click 'Retry Sign-In'.",
 authErrClosed:"The sign-in window was closed before completing. Please try again.",
 authErrProviderDisabled:"Enable the Google sign-in provider in Firebase Console → Authentication → Sign-in method.",
 authErrNetwork:"Check your internet connection or third-party cookie/adblock settings and try again.",
 authErrNoKey:"Firebase is not configured (set FIREBASE_API_KEY on the server).",
 adminSignInGoogle:"Sign in with Admin Gmail",
 adminSwitchGoogle:"Switch to Admin Gmail",
 adminNeedGmailHint:"Sign in with your Admin Gmail to unlock quickly:",
 adminWrongGmailHint:"Currently signed in as {current}. Configured admin email is {expected}.",
 authModalTitle:"Account Sign In",
 authModalSubtitle:"Sign in with your email or mobile number and password, or create a new account.",
 loginGoogleOption:"Sign in with Google (Gmail)",
 orDivider:"or",authTabLogin:"Sign In",authTabRegister:"Create Account",
 authIdentifierPlaceholder:"Email or mobile number",authPasswordPlaceholder:"Password (min 6 chars)",
 authNamePlaceholder:"Your name / shop name",authNewPasswordPlaceholder:"New password (min 6 chars)",
 authLoginSubmit:"Sign In",authRegisterSubmit:"Create Account & Sign In",
 authWorkspaceWelcome:"Signed in successfully"
});
Object.assign(translations.bn,{
 bkashAllHeading:"বিকাশ সব লেনদেন",nagadAllHeading:"নগদ সব লেনদেন",
 walletTotalLabel:"মোট লেনদেন",walletCashIn:"Cash In",walletCashOut:"Cash Out",
 walletPayment:"Payment / বিক্রি",walletSendMoney:"Send Money",
 walletSearchPlaceholder:"নাম, নম্বর বা নোট খুঁজুন...",
 walletFilterAllTypes:"সব ধরন",walletPeriodAll:"সব সময়",walletPeriodToday:"আজ",walletPeriodMonth:"এই মাস",
 walletSourceLabel:"উৎস",walletSrcAgent:"এজেন্ট এন্ট্রি",walletSrcSale:"পণ্য বিক্রি",
 walletSrcComputer:"কম্পিউটার সার্ভিস",walletSrcPrint:"কার্ড / প্রিন্ট",walletSrcDue:"বাকি আদায়",
 walletLinkedTag:"অটো-হিসাব",walletShowingCount:"মোট লেনদেন: {count}টি · মোট পরিমাণ: ৳{amount}",
 walletCountUnit:"টি"
});
Object.assign(translations.en,{
 bkashAllHeading:"All bKash Transactions",nagadAllHeading:"All Nagad Transactions",
 walletTotalLabel:"Total Transactions",walletCashIn:"Cash In",walletCashOut:"Cash Out",
 walletPayment:"Payment / Sales",walletSendMoney:"Send Money",
 walletSearchPlaceholder:"Search name, phone or note...",
 walletFilterAllTypes:"All Types",walletPeriodAll:"All Time",walletPeriodToday:"Today",walletPeriodMonth:"This Month",
 walletSourceLabel:"Source",walletSrcAgent:"Agent Entry",walletSrcSale:"Product Sale",
 walletSrcComputer:"Computer Service",walletSrcPrint:"Card / Print",walletSrcDue:"Due Settled",
 walletLinkedTag:"Auto-linked",walletShowingCount:"Showing {count} transactions · Total: ৳{amount}",
 walletCountUnit:"tx"
});
Object.assign(translations.bn,{
 walletAutoHisabTitle:"অটোমেটিক বিকাশ হিসাব",walletNagadAutoHisabTitle:"অটোমেটিক নগদ হিসাব",
 walletOpeningLabel:"শুরুর ব্যালেন্স (৳)",walletCommRateLabel:"কমিশন (প্রতি ৳১০০০-এ)",
 walletBalanceLoad:"ব্যালেন্স অ্যাড / লোড",walletExportCsv:"CSV ডাউনলোড",
 walletSrcSchool:"স্কুল / কলেজ ফি",walletSrcDocument:"Word ডকুমেন্ট প্রিন্ট",
 walletCurrentBalance:"বর্তমান ওয়ালেট ব্যালেন্স",walletMoneyIn:"মোট জমা (+) ও খরচ (-)",
 walletNetCash:"হাতে নগদ হিসাব (Cash Box)",walletAutoCommission:"অটো কমিশন ও আজ/মাস",
 walletTodaySummary:"আজকের জমা",walletMonthSummary:"এই মাস",
 walletFlowCol:"জমা / খরচ",walletBalanceCol:"ব্যালেন্স",
 walletDashBalance:"অটো ব্যালেন্স",walletHisabSaved:"হিসাব ও কমিশন সেটিং সেভ হয়েছে।",
 walletOpeningPrefix:"শুরুর",walletCommissionWord:"কমিশন"
});
Object.assign(translations.en,{
 walletAutoHisabTitle:"Automatic bKash Accounting",walletNagadAutoHisabTitle:"Automatic Nagad Accounting",
 walletOpeningLabel:"Opening Balance (৳)",walletCommRateLabel:"Commission (per ৳1,000)",
 walletBalanceLoad:"Balance Load / Float",walletExportCsv:"Export CSV",
 walletSrcSchool:"School / College Fee",walletSrcDocument:"Word Doc Print",
 walletCurrentBalance:"Current Wallet Balance",walletMoneyIn:"Total In (+) & Out (-)",
 walletNetCash:"Net Cash Box Impact",walletAutoCommission:"Auto Commission & Period",
 walletTodaySummary:"Today In",walletMonthSummary:"This Month",
 walletFlowCol:"In / Out",walletBalanceCol:"Balance",
 walletDashBalance:"Auto Balance",walletHisabSaved:"Accounting & commission settings saved.",
 walletOpeningPrefix:"Opening",walletCommissionWord:"Commission"
});
Object.assign(translations.bn,{
 adminSubSettingsTitle:"সাবস্ক্রিপশন ও পেমেন্ট সেটিং (৭ দিন ফ্রি + ৳২০০/সপ্তাহ)",
 adminSubToggle:"৭ দিন ফ্রি ট্রায়াল ও সাপ্তাহিক পেমেন্ট লক চালু",
 adminSubTrialDaysLabel:"ফ্রি ট্রায়াল (দিন)",
 adminSubPriceLabel:"সাপ্তাহিক ফি (৳)",
 adminSubBkashPlaceholder:"পেমেন্ট গ্রহণের বিকাশ নম্বর (01XXXXXXXXX)",
 adminSubNagadPlaceholder:"পেমেন্ট গ্রহণের নগদ নম্বর (01XXXXXXXXX)",
 adminSubDashboardTitle:"সাবস্ক্রিপশন ও বিকাশ/নগদ পেমেন্টসমূহ",
 adminSubRevenue:"মোট আয়",
 adminSubPaidUsers:"সক্রিয় পেইড",
 adminSubTrialUsers:"ফ্রি ট্রায়াল",
 adminSubExpiredUsers:"মেয়াদ শেষ",
 adminSubPaymentsHeading:"সাম্প্রতিক বিকাশ ও নগদ পেমেন্ট",
 adminSubAccountsHeading:"সকল ইউজার সাবস্ক্রিপশন",
 subModalTitle:"সাবস্ক্রিপশন ও পেমেন্ট",
 subPlanHeadline:"৭ দিন সম্পূর্ণ ফ্রি ট্রায়াল · তারপর প্রতি সপ্তাহ (৭ দিন) ৳২০০",
 subPayInstruction:"উপরের নম্বরে Send Money / Payment করে নিচে আপনার নম্বর ও TrxID দিলে অ্যাপ অটোমেটিক চালু হবে।",
 subSelectWeeks:"প্যাকেজ মেয়াদ",
 subSenderPlaceholder:"আপনার বিকাশ/নগদ নম্বর (01XXXXXXXXX)",
 subTrxPlaceholder:"Transaction ID (TrxID যেমন: BKA9X7Y2K1)",
 subPaySubmitBtn:"পেমেন্ট নিশ্চিত ও অটো-চালু করুন",
 subHistoryTitle:"আমার পেমেন্ট হিস্ট্রি",
 subPillGuest:"৭ দিন ফ্রি ট্রায়াল",
 subPillTrial:"ফ্রি: {days} দিন বাকি",
 subPillPaid:"সক্রিয়: {days} দিন বাকি",
 subPillExpired:"মেয়াদ শেষ — পেমেন্ট করুন",
 subPillAdmin:"অ্যাডমিন আনলিমিটেড",
 subPillFree:"সবার জন্য ফ্রি",
 subStatusGuest:"লগইন করলে আপনার {trialDays} দিনের ফ্রি ট্রায়াল শুরু হবে। তারপর প্রতি সপ্তাহে ৳{price}।",
 subStatusTrial:"আপনার ফ্রি ট্রায়াল চলছে — আর {days} দিন বাকি (শেষ: {date})।",
 subStatusPaid:"আপনার পেইড সাবস্ক্রিপশন সক্রিয় — আর {days} দিন বাকি (মেয়াদ: {date})।",
 subStatusExpired:"আপনার ফ্রি ট্রায়াল বা সাপ্তাহিক মেয়াদ শেষ হয়েছে। অ্যাপ ও ওয়েবসাইট চালু রাখতে ৳{price} পেমেন্ট করুন।",
 subStatusAdmin:"অ্যাডমিন অ্যাকাউন্ট — কোনো পেমেন্ট বা মেয়াদ লক প্রযোজ্য নয়।",
 subStatusFree:"বর্তমানে সাবস্ক্রিপশন লক বন্ধ আছে (সবার জন্য উন্মুক্ত)।",
 subReceiverMissing:"অ্যাডমিন এখনো {method} নম্বর সেট করেননি। অ্যাডমিন প্যানেল থেকে নম্বর যোগ করুন অথবা সরাসরি TrxID দিন।",
 subReceiverPrefix:"{method} ({type}) নম্বর:",
 subPaySuccess:"পেমেন্ট সফল হয়েছে! অ্যাপ ও ওয়েবসাইট অটোমেটিক চালু হয়ে গেছে।",
 subLockedNotice:"৭ দিনের ফ্রি সময় শেষ হয়েছে — চালু করতে বিকাশ বা নগদে পেমেন্ট করুন।",
 subWeekOption:"{weeks} সপ্তাহ ({days} দিন) — ৳{amount}",
 subCopied:"নম্বর কপি হয়েছে",
 subColUser:"ইউজার",
 subColStatus:"অবস্থা",
 subColExpires:"মেয়াদ শেষ",
 subColMethod:"মেথড",
 subColPhone:"প্রেরক নম্বর",
 subColAmount:"টাকা",
 subGrantBtn:"+৭ দিন দিন",
 subRevokeBtn:"বাতিল করুন",
 subRevokeConfirm:"এই পেমেন্টটি বাতিল (Revoke) করলে ইউজারের মেয়াদ কমে যাবে। নিশ্চিত?",
 subGrantDone:"ইউজারের মেয়াদ +৭ দিন বাড়ানো হয়েছে।",
 subRevokedDone:"পেমেন্ট বাতিল করা হয়েছে এবং মেয়াদ আপডেট হয়েছে।",
 subBadgePaid:"পেইড",
 subBadgeTrial:"ট্রায়াল",
 subBadgeExpired:"মেয়াদ শেষ",
 subBadgeRevoked:"বাতিল"
});
Object.assign(translations.en,{
 adminSubSettingsTitle:"Subscription & Payment Settings (7 Days Free + ৳200/week)",
 adminSubToggle:"Enable 7-day free trial & weekly payment lock",
 adminSubTrialDaysLabel:"Free Trial (Days)",
 adminSubPriceLabel:"Weekly Fee (৳)",
 adminSubBkashPlaceholder:"Receiving bKash Number (01XXXXXXXXX)",
 adminSubNagadPlaceholder:"Receiving Nagad Number (01XXXXXXXXX)",
 adminSubDashboardTitle:"Subscriptions & bKash / Nagad Payments",
 adminSubRevenue:"Total Revenue",
 adminSubPaidUsers:"Active Paid",
 adminSubTrialUsers:"Free Trial",
 adminSubExpiredUsers:"Expired",
 adminSubPaymentsHeading:"Recent bKash & Nagad Payments",
 adminSubAccountsHeading:"All User Subscriptions",
 subModalTitle:"Subscription & Payment",
 subPlanHeadline:"7 Days Full Free Trial · Then ৳200 / Week (7 Days)",
 subPayInstruction:"Send Money / Payment to the number above, then enter your sender number & TrxID below to unlock automatically.",
 subSelectWeeks:"Package Duration",
 subSenderPlaceholder:"Your bKash/Nagad Number (01XXXXXXXXX)",
 subTrxPlaceholder:"Transaction ID (e.g. BKA9X7Y2K1)",
 subPaySubmitBtn:"Confirm Payment & Auto-Activate",
 subHistoryTitle:"My Payment History",
 subPillGuest:"7 Days Free Trial",
 subPillTrial:"Trial: {days}d left",
 subPillPaid:"Active: {days}d left",
 subPillExpired:"Expired — Pay ৳200",
 subPillAdmin:"Admin Unlimited",
 subPillFree:"Free Access",
 subStatusGuest:"Sign in to start your {trialDays}-day free trial, then ৳{price} per week.",
 subStatusTrial:"Your free trial is active — {days} day(s) left (ends {date}).",
 subStatusPaid:"Your weekly subscription is active — {days} day(s) left (until {date}).",
 subStatusExpired:"Your trial or weekly plan has expired. Pay ৳{price} via bKash or Nagad to unlock automatically.",
 subStatusAdmin:"Admin account — never locked.",
 subStatusFree:"Subscription enforcement is currently disabled.",
 subReceiverMissing:"Receiving {method} number is not configured yet in Admin Panel.",
 subReceiverPrefix:"{method} ({type}) Number:",
 subPaySuccess:"Payment verified! Your app and website are now active automatically.",
 subLockedNotice:"Your 7-day trial has ended — pay via bKash or Nagad to unlock.",
 subWeekOption:"{weeks} Week(s) ({days} Days) — ৳{amount}",
 subCopied:"Number copied",
 subColUser:"User",
 subColStatus:"Status",
 subColExpires:"Expires",
 subColMethod:"Method",
 subColPhone:"Sender Phone",
 subColAmount:"Amount",
 subGrantBtn:"+7 Days",
 subRevokeBtn:"Revoke",
 subRevokeConfirm:"Revoke this payment and deduct its days from the user?",
 subGrantDone:"Granted +7 days to the user.",
 subRevokedDone:"Payment revoked and access updated.",
 subBadgePaid:"Paid",
 subBadgeTrial:"Trial",
 subBadgeExpired:"Expired",
 subBadgeRevoked:"Revoked"
});
const bangladeshDistricts=[
 ["barguna","বরগুনা","Barguna"],["barishal","বরিশাল","Barishal"],["bhola","ভোলা","Bhola"],["jhalokati","ঝালকাঠি","Jhalokati"],["patuakhali","পটুয়াখালী","Patuakhali"],["pirojpur","পিরোজপুর","Pirojpur"],
 ["bandarban","বান্দরবান","Bandarban"],["brahmanbaria","ব্রাহ্মণবাড়িয়া","Brahmanbaria"],["chandpur","চাঁদপুর","Chandpur"],["chattogram","চট্টগ্রাম","Chattogram"],["cumilla","কুমিল্লা","Cumilla"],["coxsbazar","কক্সবাজার","Cox's Bazar"],["feni","ফেনী","Feni"],["khagrachhari","খাগড়াছড়ি","Khagrachhari"],["lakshmipur","লক্ষ্মীপুর","Lakshmipur"],["noakhali","নোয়াখালী","Noakhali"],["rangamati","রাঙামাটি","Rangamati"],
 ["dhaka","ঢাকা","Dhaka"],["faridpur","ফরিদপুর","Faridpur"],["gazipur","গাজীপুর","Gazipur"],["gopalganj","গোপালগঞ্জ","Gopalganj"],["kishoreganj","কিশোরগঞ্জ","Kishoreganj"],["madaripur","মাদারীপুর","Madaripur"],["manikganj","মানিকগঞ্জ","Manikganj"],["munshiganj","মুন্সিগঞ্জ","Munshiganj"],["narayanganj","নারায়ণগঞ্জ","Narayanganj"],["narsingdi","নরসিংদী","Narsingdi"],["rajbari","রাজবাড়ী","Rajbari"],["shariatpur","শরীয়তপুর","Shariatpur"],["tangail","টাঙ্গাইল","Tangail"],
 ["bagerhat","বাগেরহাট","Bagerhat"],["chuadanga","চুয়াডাঙ্গা","Chuadanga"],["jashore","যশোর","Jashore"],["jhenaidah","ঝিনাইদহ","Jhenaidah"],["khulna","খুলনা","Khulna"],["kushtia","কুষ্টিয়া","Kushtia"],["magura","মাগুরা","Magura"],["meherpur","মেহেরপুর","Meherpur"],["narail","নড়াইল","Narail"],["satkhira","সাতক্ষীরা","Satkhira"],
 ["jamalpur","জামালপুর","Jamalpur"],["mymensingh","ময়মনসিংহ","Mymensingh"],["netrokona","নেত্রকোনা","Netrokona"],["sherpur","শেরপুর","Sherpur"],
 ["bogura","বগুড়া","Bogura"],["chapainawabganj","চাঁপাইনবাবগঞ্জ","Chapainawabganj"],["joypurhat","জয়পুরহাট","Joypurhat"],["naogaon","নওগাঁ","Naogaon"],["natore","নাটোর","Natore"],["pabna","পাবনা","Pabna"],["rajshahi","রাজশাহী","Rajshahi"],["sirajganj","সিরাজগঞ্জ","Sirajganj"],
 ["dinajpur","দিনাজপুর","Dinajpur"],["gaibandha","গাইবান্ধা","Gaibandha"],["kurigram","কুড়িগ্রাম","Kurigram"],["lalmonirhat","লালমনিরহাট","Lalmonirhat"],["nilphamari","নীলফামারী","Nilphamari"],["panchagarh","পঞ্চগড়","Panchagarh"],["rangpur","রংপুর","Rangpur"],["thakurgaon","ঠাকুরগাঁও","Thakurgaon"],
 ["habiganj","হবিগঞ্জ","Habiganj"],["moulvibazar","মৌলভীবাজার","Moulvibazar"],["sunamganj","সুনামগঞ্জ","Sunamganj"],["sylhet","সিলেট","Sylhet"]
].map(([value,bn,en])=>({value,bn,en}));
const barcodeVideo=$("barcode-video"),barcodeCameraStatus=$("barcode-camera-status"),barcodeStartBtn=$("barcode-start-btn"),barcodeStopBtn=$("barcode-stop-btn");
const barcodePriceForm=$("barcode-price-form"),barcodePriceInput=$("barcode-price-input"),productPhotoForm=$("product-photo-form"),productPhotoInput=$("product-photo-input");
let barcodeStream=null,barcodeDetector=null,barcodeFrame=null,barcodeScanning=false,lastScannedBarcode="";
function findInventoryProduct(code){
 const normalized=normalizeBarcode(code);
 return productsData.find(product=>product.barcode&&normalizeBarcode(product.barcode)===normalized);
}
function renderOnlineProducts(products){
 const container=$("online-products-list");
 container.replaceChildren();
 products.forEach(product=>{
  const card=document.createElement("article");
  card.className="online-product-card";
  if(typeof product.img==="string"&&/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(product.img)){
   const image=document.createElement("img");
   image.className="online-product-image";
   image.src=product.img;
   image.alt=product.name||"";
   card.appendChild(image);
  }
  const info=document.createElement("div");
  info.className="online-product-info";
  const name=document.createElement("h3");
  name.textContent=product.name||"";
  info.appendChild(name);
  if(product.category){
   const category=document.createElement("p");
   category.className="online-product-category";
   category.textContent=product.category;
   info.appendChild(category);
  }
  const price=Number(product.sellPrice),stock=Number(product.stock);
  const priceText=document.createElement("strong");
  priceText.className="online-product-price";
  priceText.textContent="৳"+(Number.isFinite(price)?price.toLocaleString(language==="en"?"en-US":"bn-BD"):"0");
  const stockText=document.createElement("span");
  stockText.className="online-product-stock";
  stockText.textContent=`${t("stock")}: ${Number.isFinite(stock)?stock:0}`;
  info.append(priceText,stockText);
  card.appendChild(info);
  container.appendChild(card);
 });
}
async function loadOnlineProducts(district){
 const status=$("online-products-status"),request=++onlineCatalogRequest;
 $("online-products-list").replaceChildren();
 if(!district){status.textContent=t("onlineChooseDistrict");return}
 status.textContent=t("onlineLoading");
 try{
  const wsDocs=await fetchWorkspaceDocs("onlineProducts","?district="+encodeURIComponent(district)).catch(()=>[]);
  let fbDocs=[];
  if(db&&fbGetDocs&&fbQuery&&fbCollection&&fbWhere){
   try{
    const snapshot=await fbGetDocs(fbQuery(fbCollection(db,"onlineProducts"),fbWhere("district","==",district)));
    fbDocs=snapshot.docs.map(item=>({id:item.id,...item.data()}));
   }catch{}
  }
  if(request!==onlineCatalogRequest)return;
  const merged=new Map();
  [...fbDocs,...wsDocs].forEach(p=>{if(p&&p.id)merged.set(p.id,p)});
  const products=[...merged.values()];
  renderOnlineProducts(products);
  status.textContent=products.length?t("onlineFoundProducts").replace("{count}",String(products.length)):t("onlineNoProducts");
 }catch(error){
  if(request!==onlineCatalogRequest)return;
  status.textContent=t("onlineLoadError")+error.message;
 }
}
function updateBarcodeInventoryResult(code){
 const product=findInventoryProduct(code),status=$("barcode-inventory-status"),result=$("barcode-inventory-product"),image=$("barcode-local-image");
 status.hidden=false;result.hidden=!product;
 if(!product){status.textContent=t("barcodeNotInInventory");image.removeAttribute("src");image.hidden=true;return}
 status.textContent=t("barcodeLocalFound");
 $("barcode-local-name").textContent=product.name||"";
 $("barcode-local-meta").textContent=[product.category,`${product.stock??0} ${t("stock")}`].filter(Boolean).join(" · ");
 const price=Number(product.sellPrice);
 $("barcode-local-price").textContent="৳"+(Number.isFinite(price)?price.toLocaleString(language==="en"?"en-US":"bn-BD"):"0");
 image.alt=product.name||"";
 image.hidden=!product.img;
 if(product.img)image.src=product.img;else image.removeAttribute("src");
}
function googleBarcodeUrl(code,type){
 const query=encodeURIComponent(type==="price"?`${code} price`:code);
 if(type==="images")return`https://www.google.com/search?tbm=isch&q=${query}`;
 if(type==="shopping")return`https://www.google.com/search?tbm=shop&q=${query}`;
 return`https://www.google.com/search?q=${query}`;
}
let zxingReader=null,barcodeLookupRequest=0,lastOnlineBarcodeItem=null;
function showProductPhotoSearch(value){
 const code=normalizeBarcode(value)||value.trim();if(!code)return false;
 lastScannedBarcode=code;
 productPhotoInput.value=code;
 $("product-photo-result-code").textContent=code;
 $("product-google-images-link").href=googleBarcodeUrl(code,"images");
 $("product-google-details-link").href=googleBarcodeUrl(code,"details");
 const product=findInventoryProduct(code),localResult=$("product-local-photo"),image=$("product-local-image");
 localResult.hidden=!product;
 if(product){
  $("product-local-name").textContent=product.name||"";
  $("product-local-meta").textContent=[product.category,`৳${product.sellPrice??0}`].filter(Boolean).join(" · ");
  image.alt=product.name||"";
  image.hidden=!product.img;
  if(product.img)image.src=product.img;else image.removeAttribute("src");
 }else image.removeAttribute("src");
 $("product-photo-results").hidden=false;
 return true;
}
async function lookupOnlineBarcode(code){
 const status=$("barcode-online-status"),box=$("barcode-online-product"),img=$("barcode-online-image");
 const nameEl=$("barcode-online-name"),metaEl=$("barcode-online-meta"),priceEl=$("barcode-online-price");
 const offersEl=$("barcode-online-offers"),addBtn=$("barcode-add-product-btn");
 if(!status||!box)return;
 const reqId=++barcodeLookupRequest;
 lastOnlineBarcodeItem=null;
 status.hidden=false;
 status.textContent=t("onlineSearching");
 box.hidden=true;
 img.hidden=true;
 img.removeAttribute("src");
 priceEl.hidden=true;
 offersEl.replaceChildren();
 addBtn.hidden=true;
 try{
  const res=await fetch("/api/barcode/"+encodeURIComponent(code));
  const data=await res.json().catch(()=>({}));
  if(reqId!==barcodeLookupRequest)return;
  if(!res.ok||!data.found){
   status.textContent=res.ok?t("onlineProductNotFound"):(data.error||t("barcodeInvalid"));
   return;
  }
  status.textContent=t("onlineProductFound")+(data.source?` (${data.source})`:"");
  nameEl.textContent=data.title||code;
  metaEl.textContent=[data.brand,data.category,data.quantity].filter(Boolean).join(" · ");
  if(data.image){img.src=data.image;img.alt=data.title||code;img.hidden=false}
  const hasPrice=data.lowestPrice!==null||data.highestPrice!==null;
  if(hasPrice){
   const cur=data.currency==="BDT"?"৳":`${data.currency||"USD"} `;
   const low=data.lowestPrice!==null?`${cur}${data.lowestPrice}`:"";
   const high=data.highestPrice!==null&&data.highestPrice!==data.lowestPrice?` – ${cur}${data.highestPrice}`:"";
   priceEl.textContent=`${t("onlinePriceRange")}: ${low}${high}`;
   priceEl.hidden=false;
  }
  (data.offers||[]).forEach(o=>{
   const label=[o.merchant,o.price!==null?`${o.currency||""} ${o.price}`.trim():""].filter(Boolean).join(" · ");
   if(!label)return;
   const el=document.createElement(o.link?"a":"span");
   el.className="barcode-offer-chip";
   el.textContent=label;
   if(o.link){el.href=o.link;el.target="_blank";el.rel="noopener noreferrer"}
   offersEl.appendChild(el);
  });
  lastOnlineBarcodeItem={code,title:data.title||"",category:data.category||""};
  addBtn.hidden=Boolean(findInventoryProduct(code));
  box.hidden=false;
 }catch{
  if(reqId!==barcodeLookupRequest)return;
  status.textContent=t("onlineProductNotFound");
 }
}
function showBarcodeSearch(value,fromCamera=false){
 const code=normalizeBarcode(value)||value.trim();if(!code)return false;
 lastScannedBarcode=code;
 barcodePriceInput.value=code;
 $("barcode-price-result-code").textContent=code;
 $("barcode-google-price-link").href=googleBarcodeUrl(code,"price");
 $("barcode-google-shopping-link").href=googleBarcodeUrl(code,"shopping");
 $("barcode-google-images-link").href=googleBarcodeUrl(code,"images");
 $("barcode-price-results").hidden=false;
 updateBarcodeInventoryResult(code);
 if(fromCamera)barcodeCameraStatus.textContent=t("cameraResult");
 showProductPhotoSearch(code);
 lookupOnlineBarcode(code);
 return true;
}
function stopBarcodeScanner(updateStatus=true){
 barcodeScanning=false;
 if(barcodeFrame!==null)cancelAnimationFrame(barcodeFrame);
 barcodeFrame=null;
 if(zxingReader){try{zxingReader.reset()}catch{} zxingReader=null}
 if(barcodeStream)barcodeStream.getTracks().forEach(track=>track.stop());
 barcodeStream=null;barcodeDetector=null;
 barcodeVideo.srcObject=null;barcodeVideo.hidden=true;
 barcodeStartBtn.hidden=false;barcodeStopBtn.hidden=true;
 if(updateStatus)barcodeCameraStatus.textContent=t("cameraStopped");
}
async function scanBarcodeFrame(){
 if(!barcodeScanning)return;
 if(barcodeVideo.readyState>=2){
  try{
   const detections=await barcodeDetector.detect(barcodeVideo);
   if(!barcodeScanning)return;
   const code=detections.find(result=>result.rawValue)?.rawValue;
   if(code){stopBarcodeScanner(false);showBarcodeSearch(code,true);return}
  }catch(error){
   stopBarcodeScanner(false);barcodeCameraStatus.textContent=t("scanFailed")+error.message;return;
  }
 }
 if(barcodeScanning)barcodeFrame=requestAnimationFrame(scanBarcodeFrame);
}
async function openCameraStream(){
 try{
  return await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"}}});
 }catch{
  return await navigator.mediaDevices.getUserMedia({audio:false,video:true});
 }
}
async function startBarcodeScanner(){
 if(!window.isSecureContext){barcodeCameraStatus.textContent=t("cameraSecure");return}
 if(!navigator.mediaDevices?.getUserMedia){barcodeCameraStatus.textContent=t("cameraUnsupported");return}
 barcodeCameraStatus.textContent=t("cameraSearching");
 try{
  let useNative=false;
  if(window.BarcodeDetector?.getSupportedFormats){
   const supportedFormats=await window.BarcodeDetector.getSupportedFormats();
   const formats=supportedFormats.filter(format=>["code_128","code_39","code_93","codabar","ean_13","ean_8","itf","upc_a","upc_e","qr_code"].includes(format));
   if(formats.length){
    barcodeDetector=new window.BarcodeDetector({formats});
    useNative=true;
   }
  }
  if(useNative){
   barcodeStream=await openCameraStream();
   barcodeVideo.srcObject=barcodeStream;barcodeVideo.hidden=false;
   await barcodeVideo.play();
   barcodeScanning=true;barcodeStartBtn.hidden=true;barcodeStopBtn.hidden=false;
   barcodeCameraStatus.textContent=t("cameraSearching");
   scanBarcodeFrame();
   return;
  }
  if(window.ZXing?.BrowserMultiFormatReader){
   barcodeStream=await openCameraStream();
   barcodeVideo.srcObject=barcodeStream;barcodeVideo.hidden=false;
   await barcodeVideo.play();
   barcodeScanning=true;barcodeStartBtn.hidden=true;barcodeStopBtn.hidden=false;
   barcodeCameraStatus.textContent=t("cameraSearching");
   zxingReader=new window.ZXing.BrowserMultiFormatReader();
   zxingReader.decodeFromVideoElement(barcodeVideo,(result)=>{
    if(result&&barcodeScanning){
     const code=result.getText();
     if(code){stopBarcodeScanner(false);showBarcodeSearch(code,true)}
    }
   });
   return;
  }
  barcodeCameraStatus.textContent=t("cameraUnsupported");
 }catch(error){
  stopBarcodeScanner(false);
  barcodeCameraStatus.textContent=error.name==="NotAllowedError"||error.name==="SecurityError"
   ?t("cameraPermission")
   :error.name==="NotFoundError"?t("cameraNotFound"):t("cameraError")+error.message;
 }
}
async function scanBarcodeFromFile(file){
 if(!file)return;
 barcodeCameraStatus.textContent=t("imageScanning");
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();
  img.src=url;
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject});
  let code="";
  if(window.BarcodeDetector){
   try{
    const detector=new window.BarcodeDetector();
    const detections=await detector.detect(img);
    code=detections.find(r=>r.rawValue)?.rawValue||"";
   }catch{}
  }
  if(!code&&window.ZXing?.BrowserMultiFormatReader){
   try{
    const reader=new window.ZXing.BrowserMultiFormatReader();
    const result=await reader.decodeFromImageElement(img);
    code=result?.getText()||"";
   }catch{}
  }
  if(code){showBarcodeSearch(code,true)}
  else{barcodeCameraStatus.textContent=t("imageScanFailed")}
 }catch{
  barcodeCameraStatus.textContent=t("imageScanFailed");
 }finally{
  URL.revokeObjectURL(url);
  if($("barcode-image-input"))$("barcode-image-input").value="";
 }
}
$("barcode-image-btn")?.addEventListener("click",()=>$("barcode-image-input")?.click());
$("barcode-image-input")?.addEventListener("change",e=>scanBarcodeFromFile(e.target.files?.[0]));
$("barcode-add-product-btn")?.addEventListener("click",()=>{
 if(!requireLogin())return;
 openProductModal();
 if(lastOnlineBarcodeItem){
  if($("p-name"))$("p-name").value=lastOnlineBarcodeItem.title||"";
  if($("p-category"))$("p-category").value=lastOnlineBarcodeItem.category||"";
  if($("p-barcode"))$("p-barcode").value=lastOnlineBarcodeItem.code||"";
 }
});
barcodeStartBtn.addEventListener("click",startBarcodeScanner);
barcodeStopBtn.addEventListener("click",()=>stopBarcodeScanner());
barcodePriceForm.addEventListener("submit",event=>{event.preventDefault();showBarcodeSearch(barcodePriceInput.value,false)});
productPhotoForm.addEventListener("submit",event=>{event.preventDefault();showProductPhotoSearch(productPhotoInput.value)});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&barcodeScanning)stopBarcodeScanner()});
window.addEventListener("pagehide",()=>stopBarcodeScanner(false));
let language=localStorage.getItem("sera-language")==="en"?"en":"bn";
const storedTheme=localStorage.getItem("sera-theme");
let theme=storedTheme==="dark"||storedTheme==="night"?storedTheme:"light";
function t(key){return translations[language][key]||translations.bn[key]||key}
function renderDistrictOptions(){
 ["online-publish-district","online-district-filter"].forEach(id=>{
  const select=$(id);if(!select)return;
  const selected=select.value;
  select.innerHTML=`<option value="">${escapeHtml(t("selectDistrict"))}</option>`+bangladeshDistricts.map(district=>`<option value="${district.value}">${escapeHtml(district[language])}</option>`).join("");
  if(bangladeshDistricts.some(district=>district.value===selected))select.value=selected;
 });
}
function applyTheme(){
 document.body.dataset.theme=theme;
 $("theme-select").value=theme;
}
function applyLanguage(){
 document.documentElement.lang=language;
 document.title=t("appTitle");
 document.querySelectorAll("[data-i18n]").forEach(node=>{const key=node.dataset.i18n;if(translations[language][key])node.textContent=t(key)});
 document.querySelectorAll("[data-i18n-placeholder]").forEach(node=>{node.placeholder=t(node.dataset.i18nPlaceholder)});
 renderDistrictOptions();
 const businessDate=$("business-date");
 if(businessDate)businessDate.textContent=new Intl.DateTimeFormat(language==="en"?"en-GB":"bn-BD",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Dhaka"}).format(new Date());
 const selector=$("language-select");if(selector)selector.value=language;
 if($("settings-status").textContent)$("settings-status").textContent=t(settingsStatusKey);
 if(deleteAllStatusKey)$("delete-all-data-status").textContent=t(deleteAllStatusKey);
 if(currentUser)renderDashboardTable(productsData);
 else tableBody.innerHTML=`<tr><td colspan="7" class="center">${t("loginToView")}</td></tr>`;
 renderSalesSummary(salesData);updateSellModalWalletInfo();
 renderProductPages();renderCachedModules();updateComputerPrice();
 applySiteBanner();renderAdminBusinessStats();
 if(adminOverviewCache)renderAdminOverview(adminOverviewCache);
 renderSubscriptionUi();
 if(!jarvisHistory.length)renderJarvisMessages();
 if(jarvisInitialized){renderJarvisMemory();updateJarvisLiveBar();}
}
const loginBtn=$("login-btn"),logoutBtn=$("logout-btn"),userProfile=$("user-profile"),userName=$("user-name"),userPhoto=$("user-photo");
const modal=$("modal"),addBtn=$("add-btn"),closeModalBtn=$("close-modal"),form=$("add-product-form"),tableBody=$("product-tbody"),downloadPdfBtn=$("download-pdf-btn");
const productCategoryInput=$("p-category");
const languageSelect=$("language-select");
let presetProductCategory="";
applyTheme();
applyLanguage();
languageSelect.addEventListener("change",()=>{language=languageSelect.value==="en"?"en":"bn";localStorage.setItem("sera-language",language);applyLanguage()});
$("online-publish-enabled").addEventListener("change",e=>{$("online-publish-district").disabled=!e.target.checked});
$("online-district-filter").addEventListener("change",()=>loadOnlineProducts($("online-district-filter").value));
$("theme-select").addEventListener("change",()=>{theme=$("theme-select").value;localStorage.setItem("sera-theme",theme);applyTheme()});
$("cs-color").addEventListener("change",updateComputerPrice);
$("cs-qty").addEventListener("input",updateComputerPrice);
 $("cs-name").addEventListener("change",updateComputerPrice);
updateComputerPrice();
["document-pages","document-page-rate"].forEach(id=>$(id)?.addEventListener("input",updateSchoolDocumentTotal));
updateSchoolDocumentTotal();
$("school-add-btn")?.addEventListener("click",()=>{
 showPage("school");
 $("school-form")?.scrollIntoView({behavior:"smooth",block:"center"});
 $("school-name")?.focus();
});
$("print-add-btn")?.addEventListener("click",()=>{
 showPage("print");
 $("print-form")?.scrollIntoView({behavior:"smooth",block:"center"});
 $("print-name")?.focus();
});

const DEFAULT_AVATAR_SVG="data:image/svg+xml;utf8,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#4f64e8"/><circle cx="32" cy="24" r="11" fill="#fff"/><path d="M14 54c3-11 12-16 18-16s15 5 18 16" fill="#fff"/></svg>');
let toastTimer=null,authLoginBusy=false,lastAuthError=null;
function showToast(msg,tone="info",ms=4200){
 const el=$("app-toast");
 if(!el||!msg)return;
 el.textContent=msg;
 el.className="app-toast"+(tone==="warning"?" is-warning":tone==="error"?" is-error":tone==="success"?" is-success":"");
 el.hidden=false;
 if(toastTimer)clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>{el.hidden=true},ms);
}
window.showAppToast=showToast;
function alert(msg){showToast(String(msg||""),"error",4200)}
let activeDialogResolver=null;
function closeAppDialog(result){
 const m=$("app-dialog-modal");
 if(m)m.style.display="none";
 const resolve=activeDialogResolver;
 activeDialogResolver=null;
 if(resolve)resolve(result);
}
function openAppDialog({title="",message="",promptMode=false,defaultValue="",placeholder="",danger=false}){
 const m=$("app-dialog-modal"),titleEl=$("app-dialog-title"),msgEl=$("app-dialog-message"),inputEl=$("app-dialog-input"),confirmBtn=$("app-dialog-confirm");
 if(!m||!titleEl||!msgEl||!inputEl||!confirmBtn){
  return Promise.resolve(promptMode?null:false);
 }
 if(activeDialogResolver)closeAppDialog(promptMode?null:false);
 return new Promise(resolve=>{
  activeDialogResolver=resolve;
  titleEl.textContent=title||(promptMode?t("dialogPromptTitle"):t("dialogConfirmTitle"));
  msgEl.textContent=String(message||"");
  inputEl.hidden=!promptMode;
  inputEl.required=promptMode;
  inputEl.value=promptMode?String(defaultValue??""):"";
  inputEl.placeholder=placeholder||"";
  confirmBtn.classList.toggle("danger",Boolean(danger));
  confirmBtn.textContent=t("confirmAction");
  m.style.display="flex";
  setTimeout(()=>{if(promptMode)inputEl.focus();else confirmBtn.focus();},20);
 });
}
function showConfirmDialog(message,opts={}){
 return openAppDialog({title:opts.title||t("dialogConfirmTitle"),message,promptMode:false,danger:Boolean(opts.danger)});
}
function showPromptDialog(message,defaultValue="",opts={}){
 return openAppDialog({title:opts.title||t("dialogPromptTitle"),message,promptMode:true,defaultValue,placeholder:opts.placeholder||"",danger:false});
}
$("app-dialog-form")?.addEventListener("submit",e=>{
 e.preventDefault();
 const inputEl=$("app-dialog-input");
 const isPrompt=inputEl&&!inputEl.hidden;
 closeAppDialog(isPrompt?inputEl.value:true);
});
$("app-dialog-cancel")?.addEventListener("click",()=>{
 const inputEl=$("app-dialog-input");
 const isPrompt=inputEl&&!inputEl.hidden;
 closeAppDialog(isPrompt?null:false);
});
$("app-dialog-modal")?.addEventListener("click",e=>{
 if(e.target===$("app-dialog-modal")){
  const inputEl=$("app-dialog-input");
  const isPrompt=inputEl&&!inputEl.hidden;
  closeAppDialog(isPrompt?null:false);
 }
});
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"&&activeDialogResolver){
  const inputEl=$("app-dialog-input");
  const isPrompt=inputEl&&!inputEl.hidden;
  closeAppDialog(isPrompt?null:false);
 }
});
function setInlineAuthError(msg,showHelpBtn=true){
 const box=$("auth-inline-status");
 if(!box)return;
 if(!msg){box.hidden=true;box.replaceChildren();return}
 box.replaceChildren();
 const span=document.createElement("span");
 span.textContent=msg;
 box.appendChild(span);
 if(showHelpBtn){
  const btn=document.createElement("button");
  btn.type="button";
  btn.className="auth-help-trigger";
  btn.textContent=t("viewAuthFix");
  btn.onclick=()=>{if(lastAuthError)openAuthHelpModal(lastAuthError)};
  box.appendChild(btn);
 }
 box.hidden=false;
}
function describeAuthError(err){
 const code=err?.code||"";
 if(code==="auth/unauthorized-domain")return{kind:"domain",summary:t("authErrDomain"),showRedirect:false};
 if(code==="auth/popup-blocked"||code==="auth/operation-not-supported-in-this-environment")return{kind:"popup",summary:t("authErrPopupBlocked"),showRedirect:true};
 if(code==="auth/popup-closed-by-user"||code==="auth/cancelled-popup-request")return{kind:"closed",summary:t("authErrClosed"),showRedirect:true};
 if(code==="auth/operation-not-allowed")return{kind:"provider",summary:t("authErrProviderDisabled"),showRedirect:false};
 if(code==="auth/network-request-failed")return{kind:"network",summary:t("authErrNetwork"),showRedirect:false};
 if(code==="auth/no-config")return{kind:"config",summary:t("authErrNoKey"),showRedirect:false};
 return{kind:"other",summary:t("loginFailed")+(err?.message||code||"Unknown error"),showRedirect:true};
}
function openAuthHelpModal(err){
 lastAuthError=err;
 const info=describeAuthError(err);
 const modalEl=$("auth-help-modal"),msgEl=$("auth-help-message"),domBox=$("auth-help-domain-box"),domCode=$("auth-help-domain-code"),stepsEl=$("auth-help-steps"),consoleLink=$("auth-console-link"),redirBtn=$("auth-retry-redirect-btn");
 if(msgEl)msgEl.textContent=info.summary;
 if(domBox)domBox.hidden=info.kind!=="domain";
 if(info.kind==="domain"){
  if(domCode)domCode.textContent=window.location.hostname;
  if(stepsEl){
   stepsEl.replaceChildren();
   [t("authStep1"),t("authStep2"),t("authStep3")].forEach(txt=>{
    const li=document.createElement("li");li.textContent=txt;stepsEl.appendChild(li);
   });
  }
  if(consoleLink){
   const pid=encodeURIComponent(firebaseConfig.projectId||"sera-business-hub");
   consoleLink.href=`https://console.firebase.google.com/project/${pid}/authentication/settings`;
  }
 }
 if(redirBtn)redirBtn.hidden=!info.showRedirect||!auth||!provider;
 if(modalEl)modalEl.style.display="flex";
}
function closeAuthHelpModal(){
 const modalEl=$("auth-help-modal");
 if(modalEl)modalEl.style.display="none";
}
async function triggerGoogleLogin(useRedirect=false){
 if(authLoginBusy)return;
 await firebaseInitPromise;
 if(!auth||!provider){
  const err={code:"auth/no-config",message:t("authErrNoKey")};
  setInlineAuthError(t("authErrNoKey"),true);
  openAuthHelpModal(err);
  return;
 }
 authLoginBusy=true;
 const loginSpan=loginBtn?.querySelector("span");
 const prevText=loginSpan?loginSpan.textContent:"";
 if(loginBtn)loginBtn.disabled=true;
 if(loginSpan)loginSpan.textContent=t("loggingIn");
 setInlineAuthError("",false);
 try{
  if(useRedirect){
   await signInWithRedirect(auth,provider);
   return;
  }
  await signInWithPopup(auth,provider);
  closeAuthHelpModal();
 }catch(e){
  if(e?.code==="auth/popup-blocked"&&window.self===window.top&&!useRedirect){
   try{await signInWithRedirect(auth,provider);return}catch(redirErr){e=redirErr}
  }
  const info=describeAuthError(e);
  setInlineAuthError(info.summary,true);
  if(info.kind==="domain"||info.kind==="popup"||info.kind==="provider"||info.kind==="other"){
   openAuthHelpModal(e);
  }else{
   showToast(info.summary,"warning");
  }
 }finally{
  authLoginBusy=false;
  if(loginBtn)loginBtn.disabled=false;
  if(loginSpan&&!currentUser)loginSpan.textContent=prevText||t("login");
 }
}
function openAuthModal(tab="login"){
 const m=$("auth-modal");
 if(!m)return;
 setAuthTab(tab);
 const errEl=$("ws-auth-error");
 if(errEl){errEl.hidden=true;errEl.textContent=""}
 m.style.display="flex";
}
function closeAuthModal(){
 const m=$("auth-modal");
 if(m)m.style.display="none";
}
function setAuthTab(tab){
 const isReg=tab==="register";
 $("auth-tab-login")?.classList.toggle("active",!isReg);
 $("auth-tab-register")?.classList.toggle("active",isReg);
 if($("ws-login-form"))$("ws-login-form").hidden=isReg;
 if($("ws-register-form"))$("ws-register-form").hidden=!isReg;
 const errEl=$("ws-auth-error");
 if(errEl){errEl.hidden=true;errEl.textContent=""}
}
function setWsAuthError(msg){
 const errEl=$("ws-auth-error");
 if(!errEl)return;
 errEl.hidden=!msg;
 errEl.textContent=msg||"";
}
loginBtn.addEventListener("click",()=>openAuthModal("login"));
$("modal-google-login-btn")?.addEventListener("click",()=>{closeAuthModal();triggerGoogleLogin(false)});
$("auth-modal-close-btn")?.addEventListener("click",closeAuthModal);
$("auth-modal")?.addEventListener("click",e=>{if(e.target===$("auth-modal"))closeAuthModal()});
$("auth-tab-login")?.addEventListener("click",()=>setAuthTab("login"));
$("auth-tab-register")?.addEventListener("click",()=>setAuthTab("register"));
async function staticHashPass(password,salt){
 if(window.crypto?.subtle){
  const bytes=new TextEncoder().encode(`${salt}:${password}`);
  const buf=await window.crypto.subtle.digest("SHA-256",bytes);
  return[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("");
 }
 return btoa(unescape(encodeURIComponent(`${salt}:${password}`)));
}
function staticGetAccounts(){
 try{return JSON.parse(localStorage.getItem("sera-static-ws-users")||"{}")}catch{return{}}
}
function staticSaveAccounts(map){
 try{localStorage.setItem("sera-static-ws-users",JSON.stringify(map))}catch{}
}
async function staticFallbackAuth({mode,name,identifier,password}){
 const id=String(identifier||"").trim().toLowerCase();
 if(!id||id.length<3)throw new Error("Enter a valid email or mobile number.");
 if(!password||password.length<6)throw new Error("Password must be at least 6 characters.");
 if(auth&&id.includes("@")&&fbCreateUserWithEmailAndPassword&&fbSignInWithEmailAndPassword){
  try{
   if(mode==="register"){
    const cred=await fbCreateUserWithEmailAndPassword(auth,id,password);
    if(name&&fbUpdateProfile){await fbUpdateProfile(cred.user,{displayName:name}).catch(()=>{})}
    return{firebaseDirect:true,user:cred.user};
   }
   const cred=await fbSignInWithEmailAndPassword(auth,id,password);
   return{firebaseDirect:true,user:cred.user};
  }catch(fbErr){
   const code=fbErr?.code||"";
   if(code!=="auth/operation-not-allowed"&&code!=="auth/unauthorized-domain"){
    throw fbErr;
   }
  }
 }
 staticHostMode=true;
 const accounts=staticGetAccounts();
 if(mode==="register"){
  if(accounts[id])throw new Error("An account already exists with this email or mobile. Please sign in.");
  const salt=Math.random().toString(36).slice(2)+Date.now().toString(36);
  const hash=await staticHashPass(password,salt);
  const uid="ws_loc_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,7);
  accounts[id]={uid,identifier:id,displayName:name||id.split("@")[0]||"User",salt,hash};
  staticSaveAccounts(accounts);
  const userObj={uid,email:id,displayName:accounts[id].displayName,workspaceAuth:true,staticLocal:true};
  try{localStorage.setItem("sera-static-ws-session",JSON.stringify(userObj))}catch{}
  return{firebaseDirect:false,user:userObj};
 }
 const rec=accounts[id];
 if(!rec)throw new Error("Invalid email/mobile or password.");
 const hash=await staticHashPass(password,rec.salt);
 if(hash!==rec.hash)throw new Error("Invalid email/mobile or password.");
 const userObj={uid:rec.uid,email:id,displayName:rec.displayName,workspaceAuth:true,staticLocal:true};
 try{localStorage.setItem("sera-static-ws-session",JSON.stringify(userObj))}catch{}
 return{firebaseDirect:false,user:userObj};
}
$("ws-login-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 setWsAuthError("");
 const btn=$("ws-login-submit");
 if(btn)btn.disabled=true;
 try{
  const identifier=$("ws-login-id")?.value||"",password=$("ws-login-pass")?.value||"";
  let res=null,data=null;
  try{
   res=await fetch("/api/auth/login",{
    method:"POST",
    headers:{"content-type":"application/json","x-requested-with":"fetch"},
    body:JSON.stringify({identifier,password})
   });
   const ct=res.headers.get("content-type")||"";
   if(ct.includes("application/json"))data=await res.json().catch(()=>null);
  }catch{}
  if(res&&res.ok&&data&&data.user){
   staticHostMode=false;
   workspaceSessionToken=data.token||"";
   workspaceUser=data.user;
   authMode="workspace";
   e.target.reset();
   closeAuthModal();
   handleAuthState(workspaceUser);
   showToast(t("authWorkspaceWelcome"),"success",2600);
   return;
  }
  if(res&&data&&data.error&&![404,405,501].includes(res.status)){
   throw new Error(data.error);
  }
  const fbRes=await staticFallbackAuth({mode:"login",identifier,password});
  e.target.reset();
  closeAuthModal();
  if(!fbRes.firebaseDirect){
   workspaceUser=fbRes.user;
   authMode="workspace";
   handleAuthState(workspaceUser);
  }
  showToast(t("authWorkspaceWelcome"),"success",2600);
 }catch(err){
  setWsAuthError(err?.message||"Login failed");
 }finally{
  if(btn)btn.disabled=false;
 }
});
$("ws-register-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 setWsAuthError("");
 const btn=$("ws-reg-submit");
 if(btn)btn.disabled=true;
 try{
  const name=$("ws-reg-name")?.value||"",identifier=$("ws-reg-id")?.value||"",password=$("ws-reg-pass")?.value||"";
  let res=null,data=null;
  try{
   res=await fetch("/api/auth/register",{
    method:"POST",
    headers:{"content-type":"application/json","x-requested-with":"fetch"},
    body:JSON.stringify({name,identifier,password})
   });
   const ct=res.headers.get("content-type")||"";
   if(ct.includes("application/json"))data=await res.json().catch(()=>null);
  }catch{}
  if(res&&res.ok&&data&&data.user){
   staticHostMode=false;
   workspaceSessionToken=data.token||"";
   workspaceUser=data.user;
   authMode="workspace";
   e.target.reset();
   closeAuthModal();
   handleAuthState(workspaceUser);
   showToast(t("authWorkspaceWelcome"),"success",2600);
   return;
  }
  if(res&&data&&data.error&&![404,405,501].includes(res.status)){
   throw new Error(data.error);
  }
  const fbRes=await staticFallbackAuth({mode:"register",name,identifier,password});
  e.target.reset();
  closeAuthModal();
  if(!fbRes.firebaseDirect){
   workspaceUser=fbRes.user;
   authMode="workspace";
   handleAuthState(workspaceUser);
  }
  showToast(t("authWorkspaceWelcome"),"success",2600);
 }catch(err){
  setWsAuthError(err?.message||"Registration failed");
 }finally{
  if(btn)btn.disabled=false;
 }
});
$("auth-help-close-btn")?.addEventListener("click",closeAuthHelpModal);
$("auth-help-modal")?.addEventListener("click",e=>{if(e.target===$("auth-help-modal"))closeAuthHelpModal()});
$("auth-retry-popup-btn")?.addEventListener("click",()=>{closeAuthHelpModal();triggerGoogleLogin(false)});
$("auth-retry-redirect-btn")?.addEventListener("click",()=>triggerGoogleLogin(true));
$("auth-copy-domain-btn")?.addEventListener("click",async()=>{
 try{
  await navigator.clipboard.writeText(window.location.hostname);
  showToast(t("copiedDomain")+": "+window.location.hostname,"success",2600);
 }catch{
  showToast(window.location.hostname,"info",3000);
 }
});
logoutBtn.addEventListener("click",async()=>{
 workspaceSessionToken="";
 workspaceUser=null;
 authMode="none";
 try{localStorage.removeItem("sera-static-ws-session")}catch{}
 try{await fetch("/api/auth/logout",{method:"POST",headers:{"x-requested-with":"fetch"}})}catch{}
 if(auth){try{await signOut(auth)}catch{}}
 handleAuthState(null);
});
if(userPhoto){
 userPhoto.referrerPolicy="no-referrer";
 userPhoto.onerror=()=>{userPhoto.src=DEFAULT_AVATAR_SVG};
}

const handleAuthState=user=>{
  currentUser=user;
  if(user){
    authMode=user.workspaceAuth?"workspace":"firebase";
    setInlineAuthError("",false);
    closeAuthHelpModal();
    closeAuthModal();
    loginBtn.classList.remove("is-highlight");
    loginBtn.style.display="none"; userProfile.style.display="flex"; userName.textContent=user.displayName||user.email||"ইউজার"; userPhoto.src=user.photoURL||DEFAULT_AVATAR_SVG;
    onlineSettingsReady=loadSettings();
    onlineSettingsReady.catch(error=>{console.error("Could not load online settings:",error);settingsStatusKey="";$("settings-status").textContent=t("onlineSettingsLoadError")+error.message});
    loadUserData(); loadAllModules();
    loadSubscriptionStatus();
  }else{
    authMode="none";
    onlineEnabled=false;onlineDistrict="";onlineSettingsReady=Promise.resolve();
    shopPaymentSettings={bkash:"",bkashType:"Personal",nagad:"",nagadType:"Personal"};
    if($("business-bkash"))$("business-bkash").value="";
    if($("business-bkash-type"))$("business-bkash-type").value="Personal";
    if($("business-nagad"))$("business-nagad").value="";
    if($("business-nagad-type"))$("business-nagad-type").value="Personal";
    $("online-publish-enabled").checked=false;$("online-publish-district").value="";$("online-publish-district").disabled=true;
    loginBtn.style.display="block"; userProfile.style.display="none"; tableBody.innerHTML=`<tr><td colspan="7" class="center">${t("loginToView")}</td></tr>`;
    moduleData={};salesData=[];renderSalesSummary([]);
    walletAccountingSettings={bkashOpening:0,bkashCommRate:4.1,nagadOpening:0,nagadCommRate:4.1};
    ["bkash","nagad"].forEach(p=>{
     if($(p+"-opening-input"))$(p+"-opening-input").value="0";
     if($(p+"-comm-rate-input"))$(p+"-comm-rate-input").value="4.1";
    });
    refreshWalletLedgers();
    if($("total-due-val"))$("total-due-val").textContent="৳0";
    $("school-list").innerHTML="";$("school-questions-list").innerHTML="";$("school-custom-fields").innerHTML="";$("school-documents-list").innerHTML="";$("school-documents-status").textContent="";
    clearModuleListeners();
    loadSubscriptionStatus();
  }
  if($("page-cloud")?.classList.contains("active"))loadCloudStorage();
  if($("page-admin")?.classList.contains("active"))loadAdminPanel();
};
async function restoreWorkspaceSession(){
 try{
  const res=await fetch("/api/auth/me");
  const ct=res.headers.get("content-type")||"";
  const data=res.ok&&ct.includes("application/json")?await res.json().catch(()=>null):null;
  if(data&&data.authenticated&&data.user){
   staticHostMode=false;
   workspaceUser=data.user;
   if(!currentUser||currentUser.workspaceAuth){
    authMode="workspace";
    handleAuthState(workspaceUser);
   }
   return true;
  }
  if(!res.ok||!ct.includes("application/json")){
   staticHostMode=true;
   const saved=JSON.parse(localStorage.getItem("sera-static-ws-session")||"null");
   if(saved&&saved.uid){
    workspaceUser=saved;
    if(!currentUser||currentUser.workspaceAuth){
     authMode="workspace";
     handleAuthState(workspaceUser);
    }
    return true;
   }
  }
 }catch{
  staticHostMode=true;
  try{
   const saved=JSON.parse(localStorage.getItem("sera-static-ws-session")||"null");
   if(saved&&saved.uid){
    workspaceUser=saved;
    authMode="workspace";
    handleAuthState(workspaceUser);
    return true;
   }
  }catch{}
 }
 return false;
}
restoreWorkspaceSession().then(restored=>{if(!restored&&!currentUser)handleAuthState(null)});

function requireLogin(){
 if(!currentUser){
  showToast(t("loginRequired"),"warning");
  openAuthModal("login");
  return false;
 }
 if(subscriptionState.locked){
  openSubPayModal(true);
  return false;
 }
 return true;
}
function convertBase64(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)})}
function onlineProductRef(uid,productId){return doc(db,"onlineProducts",`${uid}_${productId}`)}
function onlineProductData(product,uid,district){
 return{ownerUid:uid,sourceProductId:product.id,district,name:product.name||"",category:product.category||"",sellPrice:+product.sellPrice||0,stock:+product.stock||0,img:product.img||"",createdAt:product.createdAt||"",updatedAt:new Date().toISOString()};
}
async function publishOnlineProduct(product){
 if(!onlineEnabled)return;
 if(!onlineDistrict)throw new Error(t("selectBusinessDistrict"));
 const batch=writeBatch(db);
 batch.set(onlineProductRef(currentUser.uid,product.id),onlineProductData(product,currentUser.uid,onlineDistrict));
 await batch.commit();
}
async function deleteOnlineListings(uid){
 const snapshot=await getDocs(query(collection(db,"onlineProducts"),where("ownerUid","==",uid)));
 for(let index=0;index<snapshot.docs.length;index+=500){
  const batch=writeBatch(db);
  snapshot.docs.slice(index,index+500).forEach(item=>batch.delete(item.ref));
  await batch.commit();
 }
}
async function deleteOnlineListing(uid,productId){
 const snapshot=await getDocs(query(collection(db,"onlineProducts"),where("ownerUid","==",uid)));
 const matches=snapshot.docs.filter(item=>item.data().sourceProductId===productId);
 for(let index=0;index<matches.length;index+=500){
  const batch=writeBatch(db);
  matches.slice(index,index+500).forEach(item=>batch.delete(item.ref));
  await batch.commit();
 }
}
async function syncOnlineListings(uid,enabled,district){
 if(!enabled){await deleteOnlineListings(uid);return}
 if(!district)throw new Error(t("selectBusinessDistrict"));
 const snapshot=await getDocs(query(collection(db,"products"),where("uid","==",uid)));
 const products=snapshot.docs.map(item=>({id:item.id,...item.data()}));
 for(let index=0;index<products.length;index+=500){
  const batch=writeBatch(db);
  products.slice(index,index+500).forEach(product=>{
   batch.set(onlineProductRef(uid,product.id),onlineProductData(product,uid,district));
  });
  await batch.commit();
 }
 const published=await getDocs(query(collection(db,"onlineProducts"),where("ownerUid","==",uid)));
 const productIds=new Set(products.map(product=>product.id));
 const stale=published.docs.filter(item=>!productIds.has(item.data().sourceProductId));
 for(let index=0;index<stale.length;index+=500){
  const batch=writeBatch(db);
  stale.slice(index,index+500).forEach(item=>batch.delete(item.ref));
  await batch.commit();
 }
}
async function saveBusinessSettings(data){
 const settingsQuery=query(collection(db,"businessSettings"),where("uid","==",currentUser.uid));
 const snapshot=await getDocs(settingsQuery);
 const value={...data,uid:currentUser.uid};
 if(snapshot.empty)await addDoc(collection(db,"businessSettings"),{...value,createdAt:new Date().toISOString()});
 else await updateDoc(snapshot.docs[0].ref,value);
}

function openProductModal(category=""){
 if(!requireLogin())return;
 if(presetProductCategory&&productCategoryInput.value===presetProductCategory)productCategoryInput.value="";
 presetProductCategory=category;
 productCategoryInput.readOnly=Boolean(category);
 if(category)productCategoryInput.value=category;
 modal.style.display="flex";
}
function closeProductModal(){
 modal.style.display="none";
 productCategoryInput.readOnly=false;
}
addBtn.onclick=()=>openProductModal();
document.querySelectorAll(".open-add").forEach(b=>b.onclick=()=>openProductModal(b.closest("#page-electronics")?"ইলেকট্রনিক্স":""));
closeModalBtn.onclick=closeProductModal;
window.addEventListener("click",e=>{if(e.target===modal)closeProductModal()});

form.addEventListener("submit",async e=>{
 e.preventDefault(); if(!requireLogin())return;
 try{
  await onlineSettingsReady;
  const file=$("p-image").files[0];let img="";
  if(file)img=await convertBase64(file);
  const category=presetProductCategory||productCategoryInput.value.trim(),name=$("p-name").value.trim();
  const barcode=normalizeBarcode($("p-barcode").value);
  if(barcode&&productsData.some(product=>normalizeBarcode(product.barcode)===barcode))return alert(t("barcodeDuplicate"));
  const product={uid:currentUser.uid,name,category,barcode,productType:presetProductCategory||isElectronicsProduct({category,name})?"electronics":"general",stock:+$("p-stock").value||0,buyPrice:+$("p-buy-price").value||0,sellPrice:+$("p-sell-price").value||0,img,createdAt:new Date().toISOString()};
  const added=await addDoc(collection(db,"products"),product);
  if(onlineEnabled){
   try{await publishOnlineProduct({id:added.id,...product})}
   catch(error){alert(t("onlinePublishError")+error.message)}
  }
  form.reset();presetProductCategory="";closeProductModal();
 }catch(e){alert(t("saveFailed")+e.message)}
});

function loadUserData(){
 const qp=query(collection(db,"products"),where("uid","==",currentUser.uid));
 if(unsubscribeProducts)unsubscribeProducts();
 unsubscribeProducts=onSnapshot(qp,snap=>{
  productsData=snap.docs.map(d=>({id:d.id,...d.data()}));
  renderDashboardTable(productsData); renderProductPages(); updateCategoryPages(); renderTotals();
  if(lastScannedBarcode){updateBarcodeInventoryResult(lastScannedBarcode);showProductPhotoSearch(lastScannedBarcode)}
  updateJarvisLiveBar();
 });
 const qs=query(collection(db,"sales"),where("uid","==",currentUser.uid));
 if(unsubscribeSales)unsubscribeSales();
 unsubscribeSales=onSnapshot(qs,snap=>{
  salesData=snap.docs.map(d=>({id:d.id,...d.data()}));
  renderSalesSummary(salesData);
  refreshWalletLedgers();
 });
}
function renderDashboardTable(list){
 tableBody.innerHTML="";
 if(!list.length){tableBody.innerHTML=`<tr><td colspan="7" class="center">${t("noProducts")}</td></tr>`;return}
 list.slice(0,20).forEach(p=>tableBody.appendChild(productRow(p)));
}
function productRow(p){
 const tr=document.createElement("tr");
 tr.innerHTML=`<td>${p.img?`<img src="${p.img}" class="product-img">`:"<i class='fa-solid fa-image'></i>"}</td>
 <td><strong>${escapeHtml(p.name)}</strong></td><td>${escapeHtml(p.category)}</td><td>${p.stock}</td><td>৳${p.buyPrice}</td><td>৳${p.sellPrice}</td>
 <td><button class="small-btn success sell-btn" data-id="${p.id}">${t("sell")}</button> <button class="small-btn danger del-btn" data-id="${p.id}">${t("delete")}</button> <button class="small-btn stock-btn" data-id="${p.id}">${t("addStock")}</button> <button class="small-btn barcode-btn" data-id="${p.id}">${t("saveBarcode")}</button></td>`;
 return tr;
}
function renderTotals(){
 let stock=0,buy=0,sell=0;productsData.forEach(p=>{stock+=+p.stock||0;buy=(+p.buyPrice||0)*(+p.stock||0)+buy;sell=(+p.sellPrice||0)*(+p.stock||0)+sell});
 $("total-stock").innerHTML=`<strong>${stock}</strong>`;$("total-buy-price").innerHTML=`<strong>৳${buy}</strong>`;$("total-sell-price").innerHTML=`<strong>৳${sell}</strong>`;
}
 document.addEventListener("click",async e=>{
 const button=e.target.closest(".sell-btn, .del-btn, .stock-btn, .barcode-btn");if(!button)return;
 const id=button.dataset.id;if(!id||!requireLogin())return;const p=productsData.find(x=>x.id===id);if(!p)return;
 try{
  await onlineSettingsReady;
  if(button.classList.contains("barcode-btn")){
   const value=await showPromptDialog(t("barcodePrompt"),p.barcode||"",{title:t("saveBarcode")});
   if(value===null)return;
   const barcode=normalizeBarcode(value);
   if(!barcode)return alert(t("barcodeRequired"));
   if(productsData.some(product=>product.id!==id&&normalizeBarcode(product.barcode)===barcode))return alert(t("barcodeDuplicate"));
   await updateDoc(doc(db,"products",id),{barcode});
   return;
  }
  if(button.classList.contains("sell-btn")){if((+p.stock||0)<=0)return alert(t("stockEnded"));openSellModal(p);return}
  if(button.classList.contains("del-btn")&&await showConfirmDialog(t("deleteProductPrompt"),{danger:true})){await deleteDoc(doc(db,"products",id));if(onlineEnabled)await deleteOnlineListing(currentUser.uid,id)}
  if(button.classList.contains("stock-btn")){
   const quantity=await showPromptDialog(t("stockPrompt"),"",{title:t("addStock")});
   if(quantity===null)return;
   const amount=Number(quantity);
   if(!Number.isFinite(amount)||amount<=0)return alert(t("invalidStock"));
   const stock=(+p.stock||0)+amount;
   await updateDoc(doc(db,"products",id),{stock});
   await publishOnlineProduct({...p,stock});
  }
 }catch(err){alert(t("actionFailed")+err.message)}
});
function normalizePaymentMethod(v){
 const s=String(v||"").trim().toLowerCase();
 if(s==="bkash")return"bkash";
 if(s==="nagad")return"nagad";
 if(s==="due")return"due";
 return"cash";
}
function paymentMethodLabel(method){
 const m=normalizePaymentMethod(method);
 return m==="bkash"?t("payBkash"):m==="nagad"?t("payNagad"):m==="due"?t("payDue"):t("payCash");
}
function renderPaymentBadgeHtml(method){
 const m=normalizePaymentMethod(method);
 return`<span class="payment-method-badge is-${m}">${escapeHtml(paymentMethodLabel(m))}</span>`;
}
function renderSalesSummary(list){
 let ms=0,mp=0,cashTotal=0,bkashTotal=0,nagadTotal=0;
 (list||[]).forEach(s=>{
  const sell=+s.sellPrice||0,profit=+s.profit||0;
  ms+=sell;mp+=profit;
  const method=normalizePaymentMethod(s.paymentMethod||"cash");
  if(method==="bkash")bkashTotal+=sell;
  else if(method==="nagad")nagadTotal+=sell;
  else if(method==="cash")cashTotal+=sell;
 });
 if($("total-sales-val"))$("total-sales-val").textContent="৳"+ms;
 if($("total-profit-val"))$("total-profit-val").textContent="৳"+mp;
 if($("sales-cash-val"))$("sales-cash-val").textContent="৳"+cashTotal;
 if($("sales-bkash-val"))$("sales-bkash-val").textContent="৳"+bkashTotal;
 if($("sales-nagad-val"))$("sales-nagad-val").textContent="৳"+nagadTotal;
}
async function recordWalletPayment({method,customerName,phone,amount,note,sourceColl="",sourceId=""}){
 const m=normalizePaymentMethod(method);
 if((m!=="bkash"&&m!=="nagad")||!currentUser||!(db||isWorkspaceMode())||!(+amount>0))return;
 const coll=m==="bkash"?"bkashTransactions":"nagadTransactions";
 const payload={
  uid:currentUser.uid,
  name:String(customerName||"").trim(),
  phone:cleanPhone(String(phone||"")),
  type:"payment",
  amount:+amount||0,
  note:String(note||"").trim(),
  createdAt:new Date().toISOString()
 };
 if(sourceColl)payload.sourceColl=String(sourceColl);
 if(sourceId)payload.sourceId=String(sourceId);
 await addDoc(collection(db,coll),payload);
}
function updateSellModalWalletInfo(){
 const label=$("sell-shop-wallet-label"),copyBtn=$("sell-copy-wallet-btn");
 if(!label||!copyBtn)return;
 if(selectedSellMethod!=="bkash"&&selectedSellMethod!=="nagad"){
  label.textContent="";copyBtn.hidden=true;return;
 }
 const isBkash=selectedSellMethod==="bkash";
 const number=isBkash?shopPaymentSettings.bkash:shopPaymentSettings.nagad;
 const type=isBkash?(shopPaymentSettings.bkashType||"Personal"):(shopPaymentSettings.nagadType||"Personal");
 if(number){
  label.textContent=`${t("shopPaymentLabel")}: ${number} (${type})`;
  copyBtn.hidden=false;
  copyBtn.dataset.number=number;
 }else{
  label.textContent=t("noPaymentNumberSet");
  copyBtn.hidden=true;
  copyBtn.dataset.number="";
 }
}
function updateSellModalTotal(){
 if(!activeSellProduct)return;
 const qty=Math.max(1,Math.floor(Number($("sell-qty")?.value)||1));
 const total=(+activeSellProduct.sellPrice||0)*qty;
 if($("sell-total-display"))$("sell-total-display").textContent="৳"+total;
}
function setSellMethod(method){
 selectedSellMethod=normalizePaymentMethod(method);
 document.querySelectorAll("#sell-method-grid .sell-method-btn").forEach(btn=>{
  btn.classList.toggle("active",btn.dataset.method===selectedSellMethod);
 });
 const walletBox=$("sell-wallet-box"),dueBox=$("sell-due-box"),dueName=$("sell-due-name");
 const isWallet=selectedSellMethod==="bkash"||selectedSellMethod==="nagad";
 const isDue=selectedSellMethod==="due";
 if(walletBox)walletBox.hidden=!isWallet;
 if(dueBox)dueBox.hidden=!isDue;
 if(dueName)dueName.required=isDue;
 updateSellModalWalletInfo();
}
function openSellModal(p){
 activeSellProduct=p;
 if($("sell-product-name"))$("sell-product-name").textContent=p.name||"";
 if($("sell-product-meta"))$("sell-product-meta").textContent=`${t("stock")}: ${+p.stock||0} · ${t("sellPrice")}: ৳${+p.sellPrice||0}`;
 const qtyEl=$("sell-qty");
 if(qtyEl){qtyEl.value="1";qtyEl.max=String(Math.max(1,+p.stock||1))}
 if($("sell-wallet-phone"))$("sell-wallet-phone").value="";
 if($("sell-trx-id"))$("sell-trx-id").value="";
 if($("sell-due-name"))$("sell-due-name").value="";
 if($("sell-due-phone"))$("sell-due-phone").value="";
 setSellMethod("cash");
 updateSellModalTotal();
 if($("sell-payment-modal"))$("sell-payment-modal").style.display="flex";
}
function closeSellModal(){
 activeSellProduct=null;
 if($("sell-payment-modal"))$("sell-payment-modal").style.display="none";
}
async function completeProductSale(p,{quantity=1,paymentMethod="cash",customerPhone="",trxId="",dueCustomerName=""}={}){
 const qty=Math.floor(Number(quantity)||1);
 if(qty<=0||qty>(+p.stock||0))throw new Error(t("invalidSellQty"));
 const method=normalizePaymentMethod(paymentMethod);
 const cleanTrx=String(trxId||"").trim();
 const cleanCustPhone=cleanPhone(String(customerPhone||""));
 const cleanCustName=String(dueCustomerName||"").trim();
 if(method==="due"&&!cleanCustName)throw new Error(t("dueNameRequired"));
 const stock=(+p.stock||0)-qty;
 const buyTotal=(+p.buyPrice||0)*qty;
 const sellTotal=(+p.sellPrice||0)*qty;
 const profit=((+p.sellPrice||0)-(+p.buyPrice||0))*qty;
 const now=new Date().toISOString();
 await updateDoc(doc(db,"products",p.id),{stock});
 const addedSale=await addDoc(collection(db,"sales"),{
  uid:currentUser.uid,productId:p.id,productName:p.name,quantity:qty,
  buyPrice:buyTotal,sellPrice:sellTotal,profit,
  paymentMethod:method,trxId:cleanTrx,customerPhone:cleanCustPhone,date:now
 });
 if(onlineEnabled){try{await publishOnlineProduct({...p,stock})}catch{}}
 if(method==="bkash"||method==="nagad"){
  await recordWalletPayment({
   method,customerName:cleanCustName||p.name,phone:cleanCustPhone,amount:sellTotal,
   note:`${p.name} x${qty}${cleanTrx?` · TrxID: ${cleanTrx}`:""}`,
   sourceColl:"sales",sourceId:addedSale?.id||""
  });
 }else if(method==="due"){
  await addDoc(collection(db,"dueLedger"),{
   uid:currentUser.uid,name:cleanCustName,phone:cleanCustPhone,
   amount:sellTotal,status:"due",paymentMethod:"due",
   note:`${p.name} x${qty}`,createdAt:now
  });
 }
}
$("sell-qty")?.addEventListener("input",updateSellModalTotal);
$("sell-method-grid")?.addEventListener("click",e=>{
 const btn=e.target.closest(".sell-method-btn");
 if(btn)setSellMethod(btn.dataset.method);
});
$("sell-copy-wallet-btn")?.addEventListener("click",async()=>{
 const btn=$("sell-copy-wallet-btn"),num=btn?.dataset.number;
 if(!num)return;
 await navigator.clipboard?.writeText(num).catch(()=>{});
 btn.textContent=t("copiedNumber");
 setTimeout(()=>{btn.textContent=t("copyNumber")},1400);
});
$("sell-cancel-btn")?.addEventListener("click",closeSellModal);
window.addEventListener("click",e=>{if(e.target===$("sell-payment-modal"))closeSellModal()});
$("sell-payment-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 if(!requireLogin()||!activeSellProduct)return;
 const btn=$("sell-confirm-btn");
 if(btn)btn.disabled=true;
 try{
  await onlineSettingsReady;
  const qty=Number($("sell-qty")?.value);
  const phone=selectedSellMethod==="due"?($("sell-due-phone")?.value||""):($("sell-wallet-phone")?.value||"");
  const trxId=$("sell-trx-id")?.value||"";
  const dueName=$("sell-due-name")?.value||"";
  await completeProductSale(activeSellProduct,{
   quantity:qty,paymentMethod:selectedSellMethod,customerPhone:phone,trxId,dueCustomerName:dueName
  });
  closeSellModal();
 }catch(err){
  alert(t("actionFailed")+err.message);
 }finally{
  if(btn)btn.disabled=false;
 }
});

function renderProductPages(){
 renderCards("all-products",productsData.filter(p=>!isElectronicsProduct(p)));
 renderCards("electronics-products",productsData.filter(isElectronicsProduct));
}
function isElectronicsProduct(product){return product.productType==="electronics"||/electronics|ইলেকট্রনিক্স|electronic|টিভি|মোবাইল|ফ্রিজ|ইলেকট্রিক/i.test(`${product.category||""} ${product.name||""}`)}
function renderCards(id,list){
 const box=$(id);if(!box)return;
 if(!list.length){box.innerHTML=`<p class="center">${t("noData")}</p>`;return}
 box.innerHTML=`<table class="data-table"><thead><tr><th>${t("image")}</th><th>${t("name")}</th><th>${t("category")}</th><th>${t("stock")}</th><th>${t("buyPrice")}</th><th>${t("sellPrice")}</th><th>${t("action")}</th></tr></thead><tbody></tbody></table>`;
 const tb=box.querySelector("tbody");list.forEach(p=>tb.appendChild(productRow(p)));
}
function updateCategoryPages(){renderProductPages()}

function clearModuleListeners(){
 [unsubscribeProducts,unsubscribeSales,unsubscribeDue,unsubscribeBkash,unsubscribeNagad,unsubscribeSchoolQuestions,unsubscribeSchoolDocuments,unsubscribeComputer,unsubscribeSchoolStudents,unsubscribePrintOrders].forEach(u=>{if(u)u()});
 unsubscribeProducts=unsubscribeSales=unsubscribeDue=unsubscribeBkash=unsubscribeNagad=unsubscribeSchoolQuestions=unsubscribeSchoolDocuments=unsubscribeComputer=unsubscribeSchoolStudents=unsubscribePrintOrders=null;
}

async function saveCollection(name,data){if(!requireLogin())return false;try{const ref=await addDoc(collection(db,name),{...data,uid:currentUser.uid,createdAt:new Date().toISOString()});return ref?.id||true}catch(e){alert(t("saveError")+e.message);return false}}

$("computer-form").addEventListener("submit",async e=>{
 e.preventDefault();
 const pageBased=isPageBasedComputerService($("cs-name").value);
 const paymentMethod=normalizePaymentMethod($("cs-payment")?.value||"cash");
 const price=+$("cs-price").value||0;
 const name=$("cs-name").value,details=$("cs-details").value;
 const savedId=await saveCollection("computerServices",{name,type:pageBased?$("cs-color").value:"",qty:pageBased?(+$("cs-qty").value||1):1,details,price,paymentMethod});
 if(!savedId)return;
 if(paymentMethod==="bkash"||paymentMethod==="nagad"){
  try{await recordWalletPayment({method:paymentMethod,customerName:name,phone:"",amount:price,note:details||name,sourceColl:"computerServices",sourceId:typeof savedId==="string"?savedId:""})}catch{}
 }
 e.target.reset();updateComputerPrice();
});
$("school-form").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!requireLogin())return;
 const answers={};
 document.querySelectorAll("#school-custom-fields [data-question-id]").forEach(input=>{answers[input.dataset.questionId]=input.value.trim()});
 const schoolName=$("school-name").value.trim(),name=$("student-name").value.trim(),phone=cleanPhone($("student-phone").value),className=$("student-class").value,fee=+$("student-fee").value||0;
 const paymentMethod=normalizePaymentMethod($("school-payment")?.value||"cash");
 try{
  const added=await addDoc(collection(db,"schoolStudents"),{uid:currentUser.uid,schoolName,name,phone,className,fee,paymentMethod,answers,createdAt:new Date().toISOString()});
  if((paymentMethod==="bkash"||paymentMethod==="nagad")&&fee>0){
   try{await recordWalletPayment({method:paymentMethod,customerName:name,phone,amount:fee,note:`${schoolName}${className?` (${className})`:""}`,sourceColl:"schoolStudents",sourceId:added?.id||""})}catch{}
  }
  e.target.reset();
 }catch(error){alert(t("saveError")+error.message)}
});
$("school-question-form").addEventListener("submit",async e=>{
 e.preventDefault();if(!requireLogin())return;
 const question=$("school-question-input").value.trim();if(!question)return;
 try{await addDoc(collection(db,"schoolFormQuestions"),{uid:currentUser.uid,question,createdAt:new Date().toISOString()});e.target.reset()}
 catch(error){alert(t("saveError")+error.message)}
});
$("school-custom-fields").addEventListener("input",e=>{if(e.target.matches("[data-question-id]"))e.target.required=false});
$("school-word-file").addEventListener("change",e=>{if(e.target.files[0])$("document-file-name").value=e.target.files[0].name});
$("school-document-form").addEventListener("submit",async e=>{
 e.preventDefault();if(!requireLogin())return;
 const file=$("school-word-file").files[0];
 if(!file)return;
 if(!/\.docx?$/i.test(file.name)){alert(t("invalidWordFile"));return}
 const fileName=$("document-file-name").value.trim();
 if(!fileName){$("document-file-name").value="";$("document-file-name").reportValidity();return}
 const docPayment=normalizePaymentMethod($("document-payment")?.value||"cash");
 const docSchool=$("document-school-name").value.trim();
 const docTotal=+$("document-total-price").value||0;
 const button=e.submitter||e.target.querySelector('button[type="submit"],button:not([type])'),progress=$("school-documents-progress");button.disabled=true;progress.hidden=false;progress.value=0;$("school-documents-status").textContent=t("uploading")+" 0%";
 if(isWorkspaceMode()){
  let uploadedBlobId="";
  try{
   progress.value=50;
   const upRes=await fetch(`/api/workspace/upload-doc?name=${encodeURIComponent(file.name)}`,{
    method:"POST",headers:workspaceHeaders({"content-type":file.type||"application/octet-stream"}),body:file
   });
   const upData=await upRes.json().catch(()=>({}));
   if(!upRes.ok)throw new Error(upData.error||"Upload failed");
   uploadedBlobId=upData.blobId||"";
   progress.value=100;
   $("school-documents-status").textContent=t("savingFileDetails");
   const addedDoc=await addDoc(collection(db,"schoolDocuments"),{uid:currentUser.uid,schoolName:docSchool,fileName,blobId:uploadedBlobId,storagePath:upData.storagePath,fileUrl:upData.fileUrl,pages:+$("document-pages").value,pricePerPage:+$("document-page-rate").value,totalPrice:docTotal,paymentMethod:docPayment,createdAt:new Date().toISOString()});
   if((docPayment==="bkash"||docPayment==="nagad")&&docTotal>0){
    try{await recordWalletPayment({method:docPayment,customerName:docSchool,phone:"",amount:docTotal,note:fileName,sourceColl:"schoolDocuments",sourceId:addedDoc?.id||""})}catch{}
   }
   e.target.reset();updateSchoolDocumentTotal();$("school-documents-status").textContent=t("fileSaved");
  }catch(error){
   let message=error.message||"Upload failed";
   if(uploadedBlobId){try{await fetch(`/api/cloud/files/${encodeURIComponent(uploadedBlobId)}`,{method:"DELETE",headers:workspaceHeaders()})}catch{}}
   $("school-documents-status").textContent=t("fileError")+message;
  }finally{button.disabled=false;progress.hidden=true}
  return;
 }
 const safeName=file.name.replace(/[^\w.-]/g,"_"),path=`schoolDocuments/${currentUser.uid}/${Date.now()}_${safeName}`,fileRef=ref(storage,path);
 let uploaded=false;
 try{
  const uploadTask=uploadBytesResumable(fileRef,file,{contentType:file.type||"application/octet-stream"});
  let lastStatusUpdate=0;
  await new Promise((resolve,reject)=>uploadTask.on("state_changed",snapshot=>{
   const percentage=snapshot.totalBytes?Math.min(100,snapshot.bytesTransferred/snapshot.totalBytes*100):100;progress.value=percentage;
   const now=Date.now();
   if(now-lastStatusUpdate>=1000||percentage===100){
    const transferred=snapshot.totalBytes>=1048576?(snapshot.bytesTransferred/1048576).toFixed(1)+" / "+(snapshot.totalBytes/1048576).toFixed(1)+" MB":snapshot.bytesTransferred.toLocaleString()+" / "+snapshot.totalBytes.toLocaleString()+" bytes";
    $("school-documents-status").textContent=t("uploading")+" "+percentage.toFixed(1)+"% ("+transferred+")";lastStatusUpdate=now;
   }
  },reject,resolve));
  uploaded=true;
  $("school-documents-status").textContent=t("savingFileDetails");
  const fileUrl=await getDownloadURL(uploadTask.snapshot.ref);
  const addedDoc=await addDoc(collection(db,"schoolDocuments"),{uid:currentUser.uid,schoolName:docSchool,fileName,storagePath:path,fileUrl,pages:+$("document-pages").value,pricePerPage:+$("document-page-rate").value,totalPrice:docTotal,paymentMethod:docPayment,createdAt:new Date().toISOString()});
  if((docPayment==="bkash"||docPayment==="nagad")&&docTotal>0){
   try{await recordWalletPayment({method:docPayment,customerName:docSchool,phone:"",amount:docTotal,note:fileName,sourceColl:"schoolDocuments",sourceId:addedDoc?.id||""})}catch{}
  }
  e.target.reset();updateSchoolDocumentTotal();$("school-documents-status").textContent=t("fileSaved");
 }catch(error){
  let message=error.code==="storage/bucket-not-found"?t("storageBucketMissing"):error.code==="storage/retry-limit-exceeded"?t("uploadRetryExpired"):error.message;
  if(uploaded){try{await deleteObject(fileRef)}catch(cleanupError){message+=` (${cleanupError.message})`}}
  $("school-documents-status").textContent=t("fileError")+message;
 }
 finally{button.disabled=false;progress.hidden=true}
});
$("print-form").addEventListener("submit",async e=>{
 e.preventDefault();
 const paymentMethod=normalizePaymentMethod($("print-payment")?.value||"cash");
 const name=$("print-name").value,phone=cleanPhone($("print-phone").value),type=$("print-type").value,qty=+$("print-qty").value||1,price=+$("print-price").value||0;
 const savedId=await saveCollection("printOrders",{name,phone,type,qty,price,paymentMethod});
 if(!savedId)return;
 if(paymentMethod==="bkash"||paymentMethod==="nagad"){
  try{await recordWalletPayment({method:paymentMethod,customerName:name,phone,amount:price,note:type||"Print",sourceColl:"printOrders",sourceId:typeof savedId==="string"?savedId:""})}catch{}
 }
 e.target.reset();
});

["bkash","nagad"].forEach(prefix=>{
 $(prefix+"-type")?.addEventListener("change",e=>{
  const phoneEl=$(prefix+"-phone");
  if(phoneEl)phoneEl.required=e.target.value!=="float";
 });
});
$("bkash-form").addEventListener("submit",e=>{
 e.preventDefault();
 const txType=$("bkash-type").value;
 const name=$("bkash-name").value.trim()||(txType==="float"?t("walletBalanceLoad"):"");
 saveCollection("bkashTransactions",{name,phone:cleanPhone($("bkash-phone").value),type:txType,amount:+$("bkash-amount").value||0,note:$("bkash-note").value}).then(ok=>{
  if(ok){e.target.reset();if($("bkash-phone"))$("bkash-phone").required=true}
 });
});
$("nagad-form").addEventListener("submit",e=>{
 e.preventDefault();
 const txType=$("nagad-type").value;
 const name=$("nagad-name").value.trim()||(txType==="float"?t("walletBalanceLoad"):"");
 saveCollection("nagadTransactions",{name,phone:cleanPhone($("nagad-phone").value),type:txType,amount:+$("nagad-amount").value||0,note:$("nagad-note").value}).then(ok=>{
  if(ok){e.target.reset();if($("nagad-phone"))$("nagad-phone").required=true}
 });
});
$("due-form").addEventListener("submit",async e=>{
 e.preventDefault();
 const status=$("due-status").value;
 const payMethod=status==="paid"?normalizePaymentMethod($("due-payment")?.value||"cash"):"due";
 const name=$("due-name").value,phone=cleanPhone($("due-phone").value),amount=+$("due-amount").value||0,note=$("due-note").value;
 const savedId=await saveCollection("dueLedger",{name,phone,amount,status,paymentMethod:payMethod,note});
 if(!savedId)return;
 if(status==="paid"&&(payMethod==="bkash"||payMethod==="nagad")){
  try{await recordWalletPayment({method:payMethod,customerName:name,phone,amount,note:note||"Due paid",sourceColl:"dueLedger",sourceId:typeof savedId==="string"?savedId:""})}catch{}
 }
 e.target.reset();
});

function loadAllModules(){
 unsubscribeComputer=listenAndRender("computerServices","computer-list",["name","details","type","qty","price","paymentMethod"]);
 unsubscribeSchoolStudents=listenAndRender("schoolStudents","school-list",["schoolName","name","phone","className","fee"]);
 unsubscribePrintOrders=listenAndRender("printOrders","print-list",["name","phone","type","qty","price","paymentMethod"]);
 if(unsubscribeBkash)unsubscribeBkash(); if(unsubscribeNagad)unsubscribeNagad(); if(unsubscribeDue)unsubscribeDue();
 if(unsubscribeSchoolQuestions)unsubscribeSchoolQuestions();if(unsubscribeSchoolDocuments)unsubscribeSchoolDocuments();
 unsubscribeSchoolQuestions=onSnapshot(query(collection(db,"schoolFormQuestions"),where("uid","==",currentUser.uid)),snapshot=>{
  moduleData.schoolQuestions=snapshot.docs.map(d=>({id:d.id,...d.data()}));renderSchoolQuestions();renderSchoolFormFields();renderSchoolStudents();
 });
 unsubscribeSchoolDocuments=onSnapshot(query(collection(db,"schoolDocuments"),where("uid","==",currentUser.uid)),snapshot=>{
  moduleData.schoolDocuments=snapshot.docs.map(d=>({id:d.id,...d.data()}));renderSchoolDocuments();refreshWalletLedgers();
 });
 const qB=query(collection(db,"bkashTransactions"),where("uid","==",currentUser.uid));unsubscribeBkash=onSnapshot(qB,s=>{moduleData.bkash=s.docs.map(d=>({id:d.id,...d.data()}));renderAgent("bkash-list",moduleData.bkash,"bkashTransactions");});
 const qN=query(collection(db,"nagadTransactions"),where("uid","==",currentUser.uid));unsubscribeNagad=onSnapshot(qN,s=>{moduleData.nagad=s.docs.map(d=>({id:d.id,...d.data()}));renderAgent("nagad-list",moduleData.nagad,"nagadTransactions");});
 const qD=query(collection(db,"dueLedger"),where("uid","==",currentUser.uid));unsubscribeDue=onSnapshot(qD,s=>{moduleData.due=s.docs.map(d=>({id:d.id,...d.data()}));renderDue(moduleData.due);let total=moduleData.due.filter(x=>x.status!=="paid").reduce((n,x)=>n+(+x.amount||0),0);$("total-due-val").textContent="৳"+total;refreshWalletLedgers();});
}
function listenAndRender(coll,id,fields){
 const q=query(collection(db,coll),where("uid","==",currentUser.uid));return onSnapshot(q,s=>{moduleData[coll]=s.docs.map(d=>({id:d.id,...d.data()}));if(coll==="schoolStudents")renderSchoolStudents();else renderGeneric(id,moduleData[coll],coll,fields);if(coll==="computerServices"||coll==="printOrders"||coll==="schoolStudents")refreshWalletLedgers();});
}
function renderCachedModules(){
 if(moduleData.computerServices)renderGeneric("computer-list",moduleData.computerServices,"computerServices",["name","details","type","qty","price","paymentMethod"]);
 if(moduleData.schoolStudents)renderSchoolStudents();
 if(moduleData.schoolQuestions){renderSchoolQuestions();renderSchoolFormFields()}
 if(moduleData.schoolDocuments)renderSchoolDocuments();
 if(moduleData.printOrders)renderGeneric("print-list",moduleData.printOrders,"printOrders",["name","phone","type","qty","price","paymentMethod"]);
 refreshWalletLedgers();
 if(moduleData.due)renderDue(moduleData.due);
}
function renderSchoolFormFields(){
 const box=$("school-custom-fields");box.innerHTML="";
 (moduleData.schoolQuestions||[]).forEach(item=>{
  const input=document.createElement("input");input.dataset.questionId=item.id;input.placeholder=item.question;input.setAttribute("aria-label",item.question);box.appendChild(input);
 });
}
function renderSchoolQuestions(){
 const box=$("school-questions-list"),questions=moduleData.schoolQuestions||[];
 if(!questions.length){box.innerHTML=`<p class="center">${t("noRecords")}</p>`;return}
 box.innerHTML=`<ul>${questions.map(q=>`<li>${escapeHtml(q.question)} <button type="button" class="small-btn danger" data-school-question-id="${q.id}">${t("removeQuestion")}</button></li>`).join("")}</ul>`;
}
function renderSchoolStudents(){
 const questions=moduleData.schoolQuestions||[],students=moduleData.schoolStudents||[],box=$("school-list");
 if(!students.length){box.innerHTML=`<p class="center">${t("noRecords")}</p>`;return}
 const fields=[["schoolName",t("schoolName")],["name",t("studentName")],["phone",t("phone")],["className",t("class")],["fee",t("fee")],...questions.map(q=>[q.id,q.question])];
 box.innerHTML=`<table class="data-table"><thead><tr>${fields.map(([,label])=>`<th>${escapeHtml(label)}</th>`).join("")}<th>${t("action")}</th></tr></thead><tbody>${students.map(student=>`<tr>${fields.map(([key])=>`<td>${escapeHtml(student.answers?.[key]??student[key]??"")}</td>`).join("")}<td><button class="small-btn danger" data-coll="schoolStudents" data-id="${student.id}">${t("delete")}</button></td></tr>`).join("")}</tbody></table>`;
}
function renderSchoolDocuments(){
 const box=$("school-documents-list"),documents=moduleData.schoolDocuments||[];
 if(!documents.length){box.innerHTML=`<p class="center">${t("noDocuments")}</p>`;return}
 box.innerHTML=`<table class="data-table"><thead><tr><th>${t("schoolName")}</th><th>${t("fileName")}</th><th>${t("pages")}</th><th>${t("pageRate")}</th><th>${t("total")}</th><th>${t("action")}</th></tr></thead><tbody>${documents.map(file=>`<tr><td>${escapeHtml(file.schoolName)}</td><td>${renderDocumentLink(file)}</td><td>${file.pages}</td><td>৳${file.pricePerPage}</td><td>৳${file.totalPrice}</td><td><button class="small-btn danger" data-coll="schoolDocuments" data-id="${file.id}" data-storage-path="${escapeHtml(file.storagePath)}">${t("delete")}</button></td></tr>`).join("")}</tbody></table>`;
}
function renderDocumentLink(file){
 if(typeof file.fileUrl==="string"&&file.fileUrl.startsWith("/api/cloud/download/")){
  return`<button type="button" class="small-btn ws-doc-download" data-url="${escapeHtml(file.fileUrl)}" data-name="${escapeHtml(file.fileName||"document.docx")}">${escapeHtml(file.fileName)}</button>`;
 }
 try{const url=new URL(file.fileUrl,location.origin);return url.protocol==="https:"?`<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener">${escapeHtml(file.fileName)}</a>`:escapeHtml(file.fileName)}
 catch{return escapeHtml(file.fileName)}
}
function renderGeneric(id,a,coll,fields){
 const box=$(id);if(!a.length){box.innerHTML=`<p class="center">${t("noRecords")}</p>`;return}
 box.innerHTML=`<table class="data-table"><thead><tr>${fields.map(f=>`<th>${label(f,coll)}</th>`).join("")}<th>${t("action")}</th></tr></thead><tbody>${a.map(x=>`<tr>${fields.map(f=>f==="paymentMethod"?`<td>${renderPaymentBadgeHtml(x.paymentMethod||"cash")}</td>`:`<td>${escapeHtml(coll==="computerServices"&&f==="type"?(x.type==="color"?t("color"):x.type==="bw"?t("bw"):x.type==="non"?t("non"):x[f]??""):x[f]??"")}</td>`).join("")}<td><button class="small-btn danger" data-coll="${coll}" data-id="${x.id}">${t("delete")}</button></td></tr>`).join("")}</tbody></table>`;
}
function walletSourceLabel(src){
 return src==="sales"?t("walletSrcSale"):src==="computerServices"?t("walletSrcComputer"):src==="printOrders"?t("walletSrcPrint"):src==="dueLedger"?t("walletSrcDue"):src==="schoolStudents"?t("walletSrcSchool"):src==="schoolDocuments"?t("walletSrcDocument"):t("walletSrcAgent");
}
function walletTypeLabel(type){
 const k=String(type||"").toLowerCase();
 if(k==="cash-in")return t("walletCashIn");
 if(k==="cash-out")return t("walletCashOut");
 if(k==="send-money")return t("walletSendMoney");
 if(k==="float")return t("walletBalanceLoad");
 return"Payment";
}
function getWalletOpening(m){return m==="nagad"?(Number(walletAccountingSettings.nagadOpening)||0):(Number(walletAccountingSettings.bkashOpening)||0)}
function getWalletCommRate(m){
 const r=m==="nagad"?Number(walletAccountingSettings.nagadCommRate):Number(walletAccountingSettings.bkashCommRate);
 return Number.isFinite(r)&&r>=0?r:4.1;
}
function walletDelta(type,amount){
 const a=Math.max(0,+amount||0);
 const k=String(type||"").toLowerCase();
 if(k==="cash-in"||k==="send-money")return -a;
 return a;
}
function buildMergedWalletTransactions(walletMethod){
 const m=walletMethod==="nagad"?"nagad":"bkash";
 const validTypes=["cash-in","cash-out","payment","send-money","float"];
 const directRaw=Array.isArray(m==="bkash"?moduleData.bkash:moduleData.nagad)?(m==="bkash"?moduleData.bkash:moduleData.nagad):[];
 const direct=directRaw.map(x=>({
  ...x,
  type:validTypes.includes(String(x.type||"").toLowerCase())?String(x.type).toLowerCase():"payment",
  amount:+x.amount||0,
  _createdMs:Date.parse(x.createdAt||0)||0,
  _source:x.sourceColl||"agent",
  _isDirect:true
 }));
 const consumedDirectIdx=new Set();
 const derivedCandidates=[];
 (salesData||[]).forEach(s=>{
  if(normalizePaymentMethod(s.paymentMethod||"cash")!==m)return;
  derivedCandidates.push({
   id:s.id||"",name:s.productName||"",phone:s.customerPhone||"",type:"payment",
   amount:+s.sellPrice||0,
   note:`${s.productName||""} x${s.quantity||1}${s.trxId?` · TrxID: ${s.trxId}`:""}`.trim(),
   createdAt:s.date||s.createdAt||"",_createdMs:Date.parse(s.date||s.createdAt||0)||0,
   _source:"sales",_sourceId:s.id||"",_isDirect:false
  });
 });
 (moduleData.computerServices||[]).forEach(c=>{
  if(normalizePaymentMethod(c.paymentMethod||"cash")!==m)return;
  derivedCandidates.push({
   id:c.id||"",name:c.name||"",phone:"",type:"payment",amount:+c.price||0,
   note:c.details||c.name||"",createdAt:c.createdAt||"",_createdMs:Date.parse(c.createdAt||0)||0,
   _source:"computerServices",_sourceId:c.id||"",_isDirect:false
  });
 });
 (moduleData.printOrders||[]).forEach(o=>{
  if(normalizePaymentMethod(o.paymentMethod||"cash")!==m)return;
  derivedCandidates.push({
   id:o.id||"",name:o.name||"",phone:o.phone||"",type:"payment",amount:+o.price||0,
   note:o.type||"Print",createdAt:o.createdAt||"",_createdMs:Date.parse(o.createdAt||0)||0,
   _source:"printOrders",_sourceId:o.id||"",_isDirect:false
  });
 });
 (moduleData.schoolStudents||[]).forEach(st=>{
  if(normalizePaymentMethod(st.paymentMethod||"cash")!==m||!(+st.fee>0))return;
  derivedCandidates.push({
   id:st.id||"",name:st.name||"",phone:st.phone||"",type:"payment",amount:+st.fee||0,
   note:`${st.schoolName||""}${st.className?` (${st.className})`:""}`.trim(),
   createdAt:st.createdAt||"",_createdMs:Date.parse(st.createdAt||0)||0,
   _source:"schoolStudents",_sourceId:st.id||"",_isDirect:false
  });
 });
 (moduleData.schoolDocuments||[]).forEach(docItem=>{
  if(normalizePaymentMethod(docItem.paymentMethod||"cash")!==m||!(+docItem.totalPrice>0))return;
  derivedCandidates.push({
   id:docItem.id||"",name:docItem.schoolName||"",phone:"",type:"payment",amount:+docItem.totalPrice||0,
   note:docItem.fileName||"",createdAt:docItem.createdAt||"",_createdMs:Date.parse(docItem.createdAt||0)||0,
   _source:"schoolDocuments",_sourceId:docItem.id||"",_isDirect:false
  });
 });
 (moduleData.due||[]).forEach(d=>{
  if(d.status!=="paid"||normalizePaymentMethod(d.paymentMethod||"cash")!==m)return;
  derivedCandidates.push({
   id:d.id||"",name:d.name||"",phone:d.phone||"",type:"payment",amount:+d.amount||0,
   note:d.note||t("walletSrcDue"),createdAt:d.createdAt||"",_createdMs:Date.parse(d.createdAt||0)||0,
   _source:"dueLedger",_sourceId:d.id||"",_isDirect:false
  });
 });
 const unlinkedDerived=[];
 derivedCandidates.forEach(cand=>{
  let matchIdx=-1;
  if(cand._sourceId){
   matchIdx=direct.findIndex((d,i)=>!consumedDirectIdx.has(i)&&d.sourceColl===cand._source&&d.sourceId===cand._sourceId);
  }
  if(matchIdx<0){
   matchIdx=direct.findIndex((d,i)=>{
    if(consumedDirectIdx.has(i)||d.type!=="payment")return false;
    if(Math.abs((+d.amount||0)-(+cand.amount||0))>0.01)return false;
    return Math.abs((d._createdMs||0)-(cand._createdMs||0))<=15000;
   });
  }
  if(matchIdx>=0){
   consumedDirectIdx.add(matchIdx);
   if(direct[matchIdx]._source==="agent")direct[matchIdx]._source=cand._source;
   if(!direct[matchIdx].name&&cand.name)direct[matchIdx].name=cand.name;
  }else{
   unlinkedDerived.push(cand);
  }
 });
 const chronological=[...direct,...unlinkedDerived].sort((a,b)=>(a._createdMs||0)-(b._createdMs||0)||String(a.createdAt||"").localeCompare(String(b.createdAt||"")));
 let running=getWalletOpening(m);
 chronological.forEach(item=>{
  const delta=walletDelta(item.type,item.amount);
  running=Math.round((running+delta)*100)/100;
  item._delta=delta;
  item._balanceAfter=running;
 });
 return chronological.reverse();
}
function calculateWalletAccounting(m,allTx){
 const opening=getWalletOpening(m),commRate=getWalletCommRate(m);
 const now=new Date(),ty=now.getFullYear(),tm=now.getMonth(),td=now.getDate();
 let totalIn=0,totalOut=0,cashInSum=0,cashOutSum=0,paymentSum=0,sendMoneySum=0,floatSum=0;
 let todayIn=0,todayOut=0,todayCommVol=0,monthIn=0,monthOut=0,monthCommVol=0;
 (allTx||[]).forEach(x=>{
  const amt=+x.amount||0,tp=x.type;
  const delta=x._delta!==undefined?x._delta:walletDelta(tp,amt);
  if(delta>=0)totalIn+=delta;else totalOut+=Math.abs(delta);
  if(tp==="cash-in")cashInSum+=amt;
  else if(tp==="cash-out")cashOutSum+=amt;
  else if(tp==="send-money")sendMoneySum+=amt;
  else if(tp==="float")floatSum+=amt;
  else paymentSum+=amt;
  if(x._createdMs){
   const dt=new Date(x._createdMs),isMonth=dt.getFullYear()===ty&&dt.getMonth()===tm,isToday=isMonth&&dt.getDate()===td;
   const isComm=tp==="cash-in"||tp==="cash-out";
   if(isToday){
    if(delta>=0)todayIn+=delta;else todayOut+=Math.abs(delta);
    if(isComm)todayCommVol+=amt;
   }
   if(isMonth){
    if(delta>=0)monthIn+=delta;else monthOut+=Math.abs(delta);
    if(isComm)monthCommVol+=amt;
   }
  }
 });
 const r2=n=>Math.round(n*100)/100;
 return{
  opening:r2(opening),commRate,
  totalIn:r2(totalIn),totalOut:r2(totalOut),
  currentBalance:r2(opening+totalIn-totalOut),
  cashInSum:r2(cashInSum),cashOutSum:r2(cashOutSum),paymentSum:r2(paymentSum),sendMoneySum:r2(sendMoneySum),floatSum:r2(floatSum),
  netCashChange:r2(cashInSum-cashOutSum-floatSum),
  totalCommission:r2(((cashInSum+cashOutSum)/1000)*commRate),
  todayIn:r2(todayIn),todayOut:r2(todayOut),todayCommission:r2((todayCommVol/1000)*commRate),
  monthIn:r2(monthIn),monthOut:r2(monthOut),monthCommission:r2((monthCommVol/1000)*commRate)
 };
}
function refreshWalletLedgers(){
 renderAgent("bkash-list",moduleData.bkash,"bkashTransactions");
 renderAgent("nagad-list",moduleData.nagad,"nagadTransactions");
 updateJarvisLiveBar();
}
function renderAgent(id,_unused,coll){
 const isNagad=coll==="nagadTransactions";
 const prefix=isNagad?"nagad":"bkash";
 const allTx=currentUser?buildMergedWalletTransactions(prefix):[];
 const acct=calculateWalletAccounting(prefix,allTx);
 const dashBalEl=$("dash-"+prefix+"-balance");
 if(dashBalEl){
  dashBalEl.textContent=currentUser?`${t("walletDashBalance")}: ৳${acct.currentBalance} · ${t("walletCommissionWord")}: ৳${acct.totalCommission}`:"";
 }
 const hisabEl=$(prefix+"-auto-hisab");
 if(hisabEl){
  const netCashTxt=(acct.netCashChange>=0?"+৳":"-৳")+Math.abs(acct.netCashChange);
  hisabEl.innerHTML=`
   <div class="agent-hisab-box is-balance"><span class="agent-hisab-label">${escapeHtml(t("walletCurrentBalance"))}</span><strong class="agent-hisab-value">৳${acct.currentBalance}</strong><span class="agent-hisab-sub">${escapeHtml(t("walletOpeningPrefix"))}: ৳${acct.opening}</span></div>
   <div class="agent-hisab-box"><span class="agent-hisab-label">${escapeHtml(t("walletMoneyIn"))}</span><strong class="agent-hisab-value delta-in">+৳${acct.totalIn}</strong><span class="agent-hisab-sub">খরচ: -৳${acct.totalOut}</span></div>
   <div class="agent-hisab-box"><span class="agent-hisab-label">${escapeHtml(t("walletNetCash"))}</span><strong class="agent-hisab-value">${netCashTxt}</strong><span class="agent-hisab-sub">Cash In ৳${acct.cashInSum} − Out ৳${acct.cashOutSum}${acct.floatSum?` − Load ৳${acct.floatSum}`:""}</span></div>
   <div class="agent-hisab-box"><span class="agent-hisab-label">${escapeHtml(t("walletAutoCommission"))}</span><strong class="agent-hisab-value">৳${acct.totalCommission}</strong><span class="agent-hisab-sub">${escapeHtml(t("walletTodaySummary"))}: +৳${acct.todayIn} / -৳${acct.todayOut} · ${escapeHtml(t("walletCommissionWord"))} ৳${acct.todayCommission}</span></div>
  `;
 }
 const strip=$(prefix+"-summary-strip");
 if(strip){
  const sums={all:0,"cash-in":0,"cash-out":0,payment:0,"send-money":0};
  const counts={all:0,"cash-in":0,"cash-out":0,payment:0,"send-money":0};
  allTx.forEach(x=>{
   const amt=+x.amount||0,tp=counts[x.type]!==undefined?x.type:"payment";
   sums.all+=amt;counts.all+=1;
   sums[tp]+=amt;counts[tp]+=1;
  });
  const unit=t("walletCountUnit");
  strip.innerHTML=[
   {key:"all",label:t("walletTotalLabel"),cls:"is-total"},
   {key:"cash-in",label:t("walletCashIn"),cls:""},
   {key:"cash-out",label:t("walletCashOut"),cls:""},
   {key:"payment",label:t("walletPayment"),cls:""},
   {key:"send-money",label:t("walletSendMoney"),cls:""}
  ].map(card=>`<div class="agent-kpi-card ${card.cls}"><span class="agent-kpi-label">${escapeHtml(card.label)}</span><strong class="agent-kpi-amount">৳${sums[card.key]}</strong><span class="agent-kpi-count">${counts[card.key]} ${escapeHtml(unit)}</span></div>`).join("");
 }
 const box=$(id);if(!box)return;
 const q=String($(prefix+"-search")?.value||"").trim().toLowerCase();
 const typeFilter=$(prefix+"-type-filter")?.value||"all";
 const periodFilter=$(prefix+"-period-filter")?.value||"all";
 const now=new Date(),todayY=now.getFullYear(),todayM=now.getMonth(),todayD=now.getDate();
 const filtered=allTx.filter(x=>{
  if(typeFilter!=="all"&&x.type!==typeFilter)return false;
  if(periodFilter!=="all"&&x._createdMs){
   const dt=new Date(x._createdMs);
   if(periodFilter==="today"&&(dt.getFullYear()!==todayY||dt.getMonth()!==todayM||dt.getDate()!==todayD))return false;
   if(periodFilter==="month"&&(dt.getFullYear()!==todayY||dt.getMonth()!==todayM))return false;
  }
  if(q){
   const hay=`${x.name||""} ${x.phone||""} ${x.note||""} ${x.type||""} ${walletSourceLabel(x._source)}`.toLowerCase();
   if(!hay.includes(q))return false;
  }
  return true;
 });
 const filteredAmt=filtered.reduce((n,x)=>n+(+x.amount||0),0);
 const metaEl=$(prefix+"-filtered-summary");
 if(metaEl){
  metaEl.textContent=allTx.length?t("walletShowingCount").replace("{count}",String(filtered.length)).replace("{amount}",String(Math.round(filteredAmt*100)/100)):"";
 }
 if(!filtered.length){box.innerHTML=`<p class="center">${t("noTransactions")}</p>`;return}
 box.innerHTML=`<table class="data-table"><thead><tr><th>${t("date")}</th><th>${t("walletSourceLabel")}</th><th>${t("name")}</th><th>${t("phone")}</th><th>${t("type")}</th><th>${t("walletFlowCol")}</th><th>${t("walletBalanceCol")}</th><th>${t("note")}</th><th>${t("action")}</th></tr></thead><tbody>${filtered.map(x=>{
  const actionCell=x._isDirect
   ?`<button class="small-btn danger" data-coll="${coll}" data-id="${x.id}">${t("delete")}</button>`
   :`<span class="agent-source-badge">${escapeHtml(t("walletLinkedTag"))}</span>`;
  const flowCls=x._delta>=0?"delta-in":"delta-out";
  const flowTxt=(x._delta>=0?"+৳":"-৳")+Math.abs(x._delta||x.amount||0);
  return`<tr><td>${formatDate(x.createdAt)}</td><td><span class="agent-source-badge">${escapeHtml(walletSourceLabel(x._source))}</span></td><td>${escapeHtml(x.name||"")}</td><td>${escapeHtml(x.phone||"")}</td><td><span class="agent-tx-type-badge is-${escapeHtml(x.type)}">${escapeHtml(walletTypeLabel(x.type))}</span></td><td class="${flowCls}">${flowTxt}</td><td class="balance-cell">৳${x._balanceAfter??0}</td><td>${escapeHtml(x.note||"")}</td><td>${actionCell}</td></tr>`;
 }).join("")}</tbody></table>`;
}
function exportWalletCsv(prefix){
 if(!requireLogin())return;
 const allTx=buildMergedWalletTransactions(prefix);
 const header=["Date","Source","Name","Phone","Type","Delta","RunningBalance","Note"];
 const esc=v=>`"${String(v??"").replace(/"/g,'""')}"`;
 const rows=allTx.map(x=>[formatDate(x.createdAt),walletSourceLabel(x._source),x.name||"",x.phone||"",walletTypeLabel(x.type),x._delta,x._balanceAfter,x.note||""].map(esc).join(","));
 const csv="\uFEFF"+[header.join(","),...rows].join("\n");
 const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");a.href=url;a.download=`${prefix}_all_transactions_${new Date().toISOString().slice(0,10)}.csv`;a.style.display="none";document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),4000);
}
["bkash","nagad"].forEach(prefix=>{
 $(prefix+"-search")?.addEventListener("input",refreshWalletLedgers);
 $(prefix+"-type-filter")?.addEventListener("change",refreshWalletLedgers);
 $(prefix+"-period-filter")?.addEventListener("change",refreshWalletLedgers);
 $(prefix+"-export-csv")?.addEventListener("click",()=>exportWalletCsv(prefix));
 $(prefix+"-hisab-form")?.addEventListener("submit",async e=>{
  e.preventDefault();
  if(!requireLogin())return;
  const openVal=Number($(prefix+"-opening-input")?.value)||0;
  const commVal=Math.max(0,Number($(prefix+"-comm-rate-input")?.value));
  const rate=Number.isFinite(commVal)?commVal:4.1;
  const patch=prefix==="nagad"
   ?{nagadOpeningBalance:openVal,nagadCommissionRate:rate}
   :{bkashOpeningBalance:openVal,bkashCommissionRate:rate};
  try{
   await saveBusinessSettings(patch);
   if(prefix==="nagad"){walletAccountingSettings.nagadOpening=openVal;walletAccountingSettings.nagadCommRate=rate}
   else{walletAccountingSettings.bkashOpening=openVal;walletAccountingSettings.bkashCommRate=rate}
   refreshWalletLedgers();
   showToast(t("walletHisabSaved"),"success",2500);
  }catch(err){showToast(t("saveError")+err.message,"error")}
 });
 $("dash-"+prefix+"-card")?.addEventListener("click",()=>showPage(prefix));
 $("dash-"+prefix+"-card")?.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" ")showPage(prefix)});
});
function renderDue(a){
 const box=$("due-list");if(!a.length){box.innerHTML=`<p class="center">${t("noDues")}</p>`;return}
 box.innerHTML=`<table class="data-table"><thead><tr><th>${t("name")}</th><th>${t("phone")}</th><th>${t("amount")}</th><th>${t("status")}</th><th>${t("paymentMethod")}</th><th>${t("note")}</th><th>${t("action")}</th></tr></thead><tbody>${a.map(x=>{
  const isPaid=x.status==="paid";
  const payCell=renderPaymentBadgeHtml(isPaid?(x.paymentMethod||"cash"):"due");
  const settleControls=isPaid?"":`<span class="due-pay-inline"><select class="due-pay-method" aria-label="Payment method"><option value="cash">${escapeHtml(t("payCash"))}</option><option value="bkash">${escapeHtml(t("payBkash"))}</option><option value="nagad">${escapeHtml(t("payNagad"))}</option></select><button type="button" class="small-btn success mark-paid-btn" data-id="${x.id}">${t("markPaid")}</button></span> `;
  return`<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.phone)}</td><td>৳${x.amount||0}</td><td>${isPaid?t("paid"):t("dueStatus")}</td><td>${payCell}</td><td>${escapeHtml(x.note||"")}</td><td>${settleControls}<button class="small-btn danger" data-coll="dueLedger" data-id="${x.id}">${t("delete")}</button></td></tr>`;
 }).join("")}</tbody></table>`;
}
document.addEventListener("click",async e=>{
 const wsDownloadBtn=e.target.closest(".ws-doc-download");
 if(wsDownloadBtn){
  if(!requireLogin())return;
  try{
   const res=await fetch(wsDownloadBtn.dataset.url,{headers:workspaceHeaders()});
   if(!res.ok)throw new Error("Download failed");
   const blob=await res.blob();
   const url=URL.createObjectURL(blob);
   const a=document.createElement("a");a.href=url;a.download=wsDownloadBtn.dataset.name||"document.docx";a.style.display="none";document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),4000);
  }catch(err){alert(t("actionFailed")+err.message)}
  return;
 }
 const markPaidBtn=e.target.closest(".mark-paid-btn");
 if(markPaidBtn){
  if(!requireLogin())return;
  const dueId=markPaidBtn.dataset.id,row=markPaidBtn.closest("tr");
  const dueItem=(moduleData.due||[]).find(x=>x.id===dueId);
  if(!dueItem)return;
  const method=normalizePaymentMethod(row?.querySelector(".due-pay-method")?.value||"cash");
  try{
   await updateDoc(doc(db,"dueLedger",dueId),{status:"paid",paymentMethod:method});
   if(method==="bkash"||method==="nagad"){
    await recordWalletPayment({method,customerName:dueItem.name,phone:dueItem.phone,amount:+dueItem.amount||0,note:dueItem.note||"Due settled",sourceColl:"dueLedger",sourceId:dueId});
   }
  }catch(err){alert(t("actionFailed")+err.message)}
  return;
 }
 const button=e.target.closest(".small-btn.danger");if(!button)return;
 try{
  if(button.dataset.schoolQuestionId){
   if(await showConfirmDialog(t("deletePrompt"),{danger:true}))await deleteDoc(doc(db,"schoolFormQuestions",button.dataset.schoolQuestionId));
   return;
  }
  if(!button.dataset.coll||!(await showConfirmDialog(t("deletePrompt"),{danger:true})))return;
  if(button.dataset.coll==="schoolDocuments"&&button.dataset.storagePath&&!isWorkspaceMode()&&!button.dataset.storagePath.startsWith("workspaceDocs/"))await deleteObject(ref(storage,button.dataset.storagePath));
  await deleteDoc(doc(db,button.dataset.coll,button.dataset.id));
 }catch(err){alert(t("actionFailed")+err.message)}
});

function label(x,coll){if(coll==="computerServices"&&x==="type")return t("printType");return({name:t("name"),schoolName:t("schoolName"),phone:t("phone"),details:t("details"),price:t("price"),className:t("className"),fee:t("fee"),type:t("type"),qty:t("orderQuantity"),paymentMethod:t("paymentMethod")}[x]||x)}
function isPageBasedComputerService(name){return /Printing|Photocopy|Typing and Printing|All Print/.test(name)}
function updateComputerPrice(){
 const pageBased=isPageBasedComputerService($("cs-name").value),colorSelect=$("cs-color"),quantityInput=$("cs-qty"),priceInput=$("cs-price");
 colorSelect.hidden=!pageBased;quantityInput.hidden=!pageBased;priceInput.readOnly=pageBased;
 priceInput.placeholder=t(pageBased?"totalPrice":"price");
 if(pageBased){
  const qty=Number(quantityInput.value),rate=colorSelect.value==="color"?10:5;
  priceInput.value=Number.isInteger(qty)&&qty>0?qty*rate:"";
 }
}
function updateSchoolDocumentTotal(){
 const pages=Number($("document-pages").value),rate=Number($("document-page-rate").value);
 $("document-total-price").value=Number.isInteger(pages)&&pages>0&&Number.isFinite(rate)&&rate>=0?pages*rate:"";
}
function cleanPhone(v){return v.replace(/[^\d+]/g,"")}
function normalizeBarcode(v){const bn="০১২৩৪৫৬৭৮৯";return String(v??"").replace(/[০-৯]/g,d=>String(bn.indexOf(d))).replace(/[\s-]/g,"").toUpperCase()}
function formatDate(v){try{return new Date(v).toLocaleString(language==="en"?"en-US":"bn-BD")}catch{return v||""}}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]))}

$("settings-form").addEventListener("submit",async e=>{
 e.preventDefault();if(!requireLogin())return;
 try{
  await onlineSettingsReady;
  const previous={onlineEnabled,onlineDistrict};
  const enabled=$("online-publish-enabled").checked,district=$("online-publish-district").value||onlineDistrict;
  if(enabled&&!district){alert(t("selectBusinessDistrict"));return}
  const businessBkash=cleanPhone($("business-bkash")?.value||""),businessBkashType=$("business-bkash-type")?.value||"Personal";
  const businessNagad=cleanPhone($("business-nagad")?.value||""),businessNagadType=$("business-nagad-type")?.value||"Personal";
  const data={businessName:$("business-name").value,businessPhone:cleanPhone($("business-phone").value),businessAddress:$("business-address").value,businessBkash,businessBkashType,businessNagad,businessNagadType,onlineEnabled:enabled,onlineDistrict:district};
  await saveBusinessSettings(data);
  shopPaymentSettings={bkash:businessBkash,bkashType:businessBkashType,nagad:businessNagad,nagadType:businessNagadType};
  updateSellModalWalletInfo();
  try{
   if(enabled)await syncOnlineListings(currentUser.uid,true,district);
   else if(previous.onlineEnabled)await syncOnlineListings(currentUser.uid,false,"");
  }catch(error){
   try{
    await saveBusinessSettings({...data,onlineEnabled:previous.onlineEnabled,onlineDistrict:previous.onlineDistrict});
    if(previous.onlineEnabled)await syncOnlineListings(currentUser.uid,true,previous.onlineDistrict);
    else if(enabled)await deleteOnlineListings(currentUser.uid);
    onlineEnabled=previous.onlineEnabled;onlineDistrict=previous.onlineDistrict;
    $("online-publish-enabled").checked=onlineEnabled;$("online-publish-district").value=onlineDistrict;$("online-publish-district").disabled=!onlineEnabled;
    settingsStatusKey="";$("settings-status").textContent=t("onlinePublishError")+error.message;
   }catch(rollbackError){
    console.error("Could not restore online listings after a failed settings save:",rollbackError);
    settingsStatusKey="";$("settings-status").textContent=t("onlinePublishError")+error.message+" "+t("onlineSettingsError")+rollbackError.message;
   }
   return;
  }
  onlineEnabled=enabled;onlineDistrict=district;onlineSettingsReady=Promise.resolve();
  settingsStatusKey=enabled?"onlineProductsPublished":"onlineProductsUnpublished";
  $("settings-status").textContent=t(settingsStatusKey);
 }catch(error){
  settingsStatusKey="";$("settings-status").textContent=t("onlineSettingsError")+error.message;
  alert(t("onlineSettingsError")+error.message);
 }
});
$("delete-all-data-btn").addEventListener("click",async e=>{
 if(!requireLogin())return;
 if(!(await showConfirmDialog(t("deleteAllConfirm"),{danger:true})))return;
 const button=e.currentTarget,status=$("delete-all-data-status");
 button.disabled=true;deleteAllStatusKey="deletingData";status.textContent=t(deleteAllStatusKey);
 try{
  if(onlineEnabled)await deleteOnlineListings(currentUser.uid);
  const collections=["products","sales","dueLedger","bkashTransactions","nagadTransactions","computerServices","schoolStudents","schoolFormQuestions","schoolDocuments","printOrders","businessSettings"];
  for(const name of collections){
   const snapshot=await getDocs(query(collection(db,name),where("uid","==",currentUser.uid)));
   if(name==="schoolDocuments"&&!isWorkspaceMode()){
    for(const item of snapshot.docs){const filePath=item.data().storagePath;if(filePath&&!String(filePath).startsWith("workspaceDocs/"))await deleteObject(ref(storage,filePath))}
   }
   for(let index=0;index<snapshot.docs.length;index+=500){
    const batch=writeBatch(db);
    snapshot.docs.slice(index,index+500).forEach(item=>batch.delete(item.ref));
    await batch.commit();
   }
  }
  $("business-name").value="";$("business-phone").value="";$("business-address").value="";
  if($("business-bkash"))$("business-bkash").value="";
  if($("business-bkash-type"))$("business-bkash-type").value="Personal";
  if($("business-nagad"))$("business-nagad").value="";
  if($("business-nagad-type"))$("business-nagad-type").value="Personal";
  shopPaymentSettings={bkash:"",bkashType:"Personal",nagad:"",nagadType:"Personal"};
  walletAccountingSettings={bkashOpening:0,bkashCommRate:4.1,nagadOpening:0,nagadCommRate:4.1};
  ["bkash","nagad"].forEach(p=>{if($(p+"-opening-input"))$(p+"-opening-input").value="0";if($(p+"-comm-rate-input"))$(p+"-comm-rate-input").value="4.1";});
  refreshWalletLedgers();
  onlineEnabled=false;onlineDistrict="";onlineSettingsReady=Promise.resolve();
  $("online-publish-enabled").checked=false;$("online-publish-district").value="";$("online-publish-district").disabled=true;
  deleteAllStatusKey="dataDeleted";status.textContent=t(deleteAllStatusKey);
 }catch(error){
  deleteAllStatusKey="deleteFailed";status.textContent=t(deleteAllStatusKey);
  alert(t("deleteError")+error.message);
 }finally{button.disabled=false}
});
async function loadSettings(){
 const q=query(collection(db,"businessSettings"),where("uid","==",currentUser.uid));const s=await getDocs(q);
 if(!s.empty){
  const x=s.docs[0].data();
  $("business-name").value=x.businessName||"";$("business-phone").value=x.businessPhone||"";$("business-address").value=x.businessAddress||"";
  shopPaymentSettings={
   bkash:x.businessBkash||"",
   bkashType:["Personal","Merchant","Agent"].includes(x.businessBkashType)?x.businessBkashType:"Personal",
   nagad:x.businessNagad||"",
   nagadType:["Personal","Merchant","Agent"].includes(x.businessNagadType)?x.businessNagadType:"Personal"
  };
  walletAccountingSettings={
   bkashOpening:Number(x.bkashOpeningBalance)||0,
   bkashCommRate:Number.isFinite(Number(x.bkashCommissionRate))?Math.max(0,Number(x.bkashCommissionRate)):4.1,
   nagadOpening:Number(x.nagadOpeningBalance)||0,
   nagadCommRate:Number.isFinite(Number(x.nagadCommissionRate))?Math.max(0,Number(x.nagadCommissionRate)):4.1
  };
  onlineEnabled=Boolean(x.onlineEnabled);onlineDistrict=bangladeshDistricts.some(district=>district.value===x.onlineDistrict)?x.onlineDistrict:"";
 }else{
  $("business-name").value="";$("business-phone").value="";$("business-address").value="";
  shopPaymentSettings={bkash:"",bkashType:"Personal",nagad:"",nagadType:"Personal"};
  walletAccountingSettings={bkashOpening:0,bkashCommRate:4.1,nagadOpening:0,nagadCommRate:4.1};
  onlineEnabled=false;onlineDistrict="";
 }
 if($("bkash-opening-input"))$("bkash-opening-input").value=String(walletAccountingSettings.bkashOpening);
 if($("bkash-comm-rate-input"))$("bkash-comm-rate-input").value=String(walletAccountingSettings.bkashCommRate);
 if($("nagad-opening-input"))$("nagad-opening-input").value=String(walletAccountingSettings.nagadOpening);
 if($("nagad-comm-rate-input"))$("nagad-comm-rate-input").value=String(walletAccountingSettings.nagadCommRate);
 if($("business-bkash"))$("business-bkash").value=shopPaymentSettings.bkash;
 if($("business-bkash-type"))$("business-bkash-type").value=shopPaymentSettings.bkashType;
 if($("business-nagad"))$("business-nagad").value=shopPaymentSettings.nagad;
 if($("business-nagad-type"))$("business-nagad-type").value=shopPaymentSettings.nagadType;
 $("online-publish-enabled").checked=onlineEnabled;
 $("online-publish-district").value=onlineDistrict;
 $("online-publish-district").disabled=!onlineEnabled;
 settingsStatusKey="settingsSavedForUser";$("settings-status").textContent=t(settingsStatusKey);
 refreshWalletLedgers();
}

document.querySelectorAll(".nav-item").forEach(item=>item.addEventListener("click",e=>{if(!item.dataset.page)return;e.preventDefault();showPage(item.dataset.page)}));
function showPage(page){
 if(!page)return;
 if(currentUser&&subscriptionState.locked&&page!=="admin"){
  openSubPayModal(true);
  return;
 }
 if(page!=="barcode"&&barcodeScanning)stopBarcodeScanner();
 document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.page===page));
 document.querySelectorAll(".page").forEach(x=>x.classList.remove("active"));
 const p=$("page-"+page);if(p)p.classList.add("active");
 if(page==="product-photos"&&lastScannedBarcode)showProductPhotoSearch(lastScannedBarcode);
 if(page==="cloud")loadCloudStorage();
 if(page==="ai-agent"){initJarvisView();updateJarvisLiveBar();}
 if(page==="admin")loadAdminPanel();
}
const initialHashPage=location.hash.replace(/^#/,"");
showPage($("page-"+initialHashPage)?initialHashPage:"dashboard");

$("search-input").addEventListener("input",e=>{
 const q=e.target.value.toLowerCase().trim();if(!q){renderDashboardTable(productsData);return}
 renderDashboardTable(productsData.filter(p=>(p.name+" "+p.category).toLowerCase().includes(q)));
});

function formatPdfNumber(value){
 const num=Number(value)||0;
 return num.toLocaleString(language==="en"?"en-US":"bn-BD");
}
function formatPdfMoney(value){
 return "৳"+formatPdfNumber(value);
}
function formatPdfDate(value){
 try{
  const date=value?new Date(value):new Date();
  return Number.isNaN(date.getTime())?"":date.toLocaleDateString(language==="en"?"en-US":"bn-BD");
 }catch{return ""}
}
function buildReportPageElement({title,businessName,userLabel,dateLabel,rows,totalSales,totalProfit,showSummary,pageNum,totalPages}){
 const page=document.createElement("div");
 page.style.cssText='width:794px;min-height:1123px;padding:42px 44px;background:#ffffff;color:#111a2e;font-family:"Noto Sans Bengali","Hind Siliguri","Nirmala UI",system-ui,sans-serif;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;';
 const top=document.createElement("div");
 const header=document.createElement("div");
 header.style.cssText="border-bottom:2px solid #111a2e;padding-bottom:14px;margin-bottom:18px;";
 const h1=document.createElement("h1");
 h1.textContent=title;
 h1.style.cssText="margin:0 0 8px 0;font-size:22px;font-weight:700;color:#111a2e;line-height:1.35;";
 header.appendChild(h1);
 if(pageNum===1){
  const meta=document.createElement("div");
  meta.style.cssText="font-size:13px;color:#334155;line-height:1.65;";
  if(businessName){
   const bLine=document.createElement("div");
   bLine.textContent=`${t("pdfBusiness")}: ${businessName}`;
   meta.appendChild(bLine);
  }
  const uLine=document.createElement("div");
  uLine.textContent=`${t("pdfUser")}: ${userLabel}`;
  const dLine=document.createElement("div");
  dLine.textContent=`${t("pdfDate")}: ${dateLabel}`;
  meta.append(uLine,dLine);
  header.appendChild(meta);
 }
 top.appendChild(header);

 const table=document.createElement("table");
 table.style.cssText="width:100%;border-collapse:collapse;font-size:13px;";
 const thead=document.createElement("thead");
 const headRow=document.createElement("tr");
 headRow.style.cssText="background:#111a2e;color:#ffffff;";
 ["#",t("productName"),t("date"),t("pdfPaymentMethod"),t("buyPrice"),t("sellPrice"),t("monthlyProfit")==="মাসিক মোট লাভ"?"লাভ":"Profit"].forEach((label,idx)=>{
  const th=document.createElement("th");
  th.textContent=label;
  th.style.cssText=`padding:9px 10px;border:1px solid #cbd5e1;font-weight:700;text-align:${idx>=4?"right":idx===0?"center":"left"};`;
  headRow.appendChild(th);
 });
 thead.appendChild(headRow);
 table.appendChild(thead);

 const tbody=document.createElement("tbody");
 if(!rows.length){
  const tr=document.createElement("tr");
  const td=document.createElement("td");
  td.colSpan=7;
  td.textContent=t("pdfNoSales");
  td.style.cssText="padding:18px;text-align:center;border:1px solid #cbd5e1;color:#64748b;";
  tr.appendChild(td);
  tbody.appendChild(tr);
 }else{
  rows.forEach((row,idx)=>{
   const tr=document.createElement("tr");
   tr.style.background=idx%2===0?"#ffffff":"#f8fafc";
   row.forEach((cell,cIdx)=>{
    const td=document.createElement("td");
    td.textContent=cell;
    td.style.cssText=`padding:8px 10px;border:1px solid #cbd5e1;word-break:break-word;text-align:${cIdx>=4?"right":cIdx===0?"center":"left"};`;
    tr.appendChild(td);
   });
   tbody.appendChild(tr);
  });
 }
 table.appendChild(tbody);
 top.appendChild(table);

 if(showSummary){
  const summary=document.createElement("div");
  summary.style.cssText="margin-top:20px;padding:14px 16px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;font-weight:700;line-height:1.8;color:#0f172a;";
  const s1=document.createElement("div");
  s1.textContent=`${t("pdfTotalSales")}: ${formatPdfMoney(totalSales)}`;
  const s2=document.createElement("div");
  s2.textContent=`${t("pdfTotalProfit")}: ${formatPdfMoney(totalProfit)}`;
  summary.append(s1,s2);
  top.appendChild(summary);
 }

 const footer=document.createElement("div");
 footer.style.cssText="margin-top:20px;padding-top:10px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:right;";
 footer.textContent=`${t("pdfPage")} ${formatPdfNumber(pageNum)} / ${formatPdfNumber(totalPages)}`;
 page.append(top,footer);
 return page;
}
function renderReportPageCanvasFallback({title,businessName,userLabel,dateLabel,rows,totalSales,totalProfit,showSummary,pageNum,totalPages}){
 const canvas=document.createElement("canvas");
 canvas.width=1588;canvas.height=2246;
 const ctx=canvas.getContext("2d");
 ctx.scale(2,2);
 ctx.fillStyle="#ffffff";
 ctx.fillRect(0,0,794,1123);
 const font=' "Noto Sans Bengali","Nirmala UI",system-ui,sans-serif';
 ctx.fillStyle="#111a2e";
 ctx.font="bold 22px"+font;
 ctx.fillText(title,44,68);
 let y=96;
 if(pageNum===1){
  ctx.font="13px"+font;
  ctx.fillStyle="#334155";
  if(businessName){ctx.fillText(`${t("pdfBusiness")}: ${businessName}`,44,y);y+=20;}
  ctx.fillText(`${t("pdfUser")}: ${userLabel}`,44,y);y+=20;
  ctx.fillText(`${t("pdfDate")}: ${dateLabel}`,44,y);y+=18;
 }
 ctx.strokeStyle="#111a2e";ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(44,y);ctx.lineTo(750,y);ctx.stroke();
 y+=18;
 const colX=[44,82,256,356,456,554,652,750];
 const headers=["#",t("productName"),t("date"),t("pdfPaymentMethod"),t("buyPrice"),t("sellPrice"),language==="en"?"Profit":"লাভ"];
 ctx.fillStyle="#111a2e";ctx.fillRect(44,y,706,32);
 ctx.fillStyle="#ffffff";ctx.font="bold 12px"+font;
 headers.forEach((h,i)=>ctx.fillText(h,colX[i]+6,y+21));
 y+=32;
 ctx.font="12px"+font;
 if(!rows.length){
  ctx.strokeStyle="#cbd5e1";ctx.lineWidth=1;ctx.strokeRect(44,y,706,40);
  ctx.fillStyle="#64748b";ctx.fillText(t("pdfNoSales"),300,y+25);
  y+=40;
 }else{
  rows.forEach((row,rIdx)=>{
   ctx.fillStyle=rIdx%2===0?"#ffffff":"#f8fafc";
   ctx.fillRect(44,y,706,30);
   ctx.strokeStyle="#cbd5e1";ctx.lineWidth=1;ctx.strokeRect(44,y,706,30);
   ctx.fillStyle="#111a2e";
   row.forEach((cell,cIdx)=>ctx.fillText(String(cell).slice(0,22),colX[cIdx]+6,y+20));
   y+=30;
  });
 }
 if(showSummary){
  y+=20;
  ctx.fillStyle="#f1f5f9";ctx.fillRect(44,y,706,64);
  ctx.strokeStyle="#cbd5e1";ctx.strokeRect(44,y,706,64);
  ctx.fillStyle="#0f172a";ctx.font="bold 14px"+font;
  ctx.fillText(`${t("pdfTotalSales")}: ${formatPdfMoney(totalSales)}`,60,y+26);
  ctx.fillText(`${t("pdfTotalProfit")}: ${formatPdfMoney(totalProfit)}`,60,y+48);
 }
 ctx.fillStyle="#64748b";ctx.font="11px"+font;
 ctx.fillText(`${t("pdfPage")} ${formatPdfNumber(pageNum)} / ${formatPdfNumber(totalPages)}`,670,1085);
 return canvas;
}

downloadPdfBtn.addEventListener("click",async()=>{
 if(!requireLogin())return;
 const {jsPDF}=window.jspdf||{};
 if(!jsPDF){alert(t("pdfError")+"jsPDF unavailable");return}
 downloadPdfBtn.disabled=true;
 const sandbox=document.createElement("div");
 sandbox.style.cssText="position:fixed;left:-10000px;top:0;z-index:-1;pointer-events:none;";
 document.body.appendChild(sandbox);
 try{
  if(document.fonts?.ready)await document.fonts.ready;
  let totalSales=0,totalProfit=0;
  const rows=salesData.map((s,i)=>{
   totalSales+=+s.sellPrice||0;
   totalProfit+=+s.profit||0;
   return[formatPdfNumber(i+1),s.productName||"",formatPdfDate(s.date),paymentMethodLabel(s.paymentMethod||"cash"),formatPdfMoney(s.buyPrice),formatPdfMoney(s.sellPrice),formatPdfMoney(s.profit)];
  });
  const firstPageSize=18,otherPageSize=22,chunks=[];
  if(!rows.length)chunks.push([]);
  else{
   chunks.push(rows.slice(0,firstPageSize));
   for(let idx=firstPageSize;idx<rows.length;idx+=otherPageSize)chunks.push(rows.slice(idx,idx+otherPageSize));
  }
  const pdf=new jsPDF({orientation:"portrait",unit:"mm",format:"a4"});
  const title=t("pdfTitle");
  const businessName=$("business-name")?.value.trim()||"";
  const userLabel=currentUser.displayName||currentUser.email||"";
  const dateLabel=formatPdfDate(new Date());
  for(let i=0;i<chunks.length;i++){
   const options={title,businessName,userLabel,dateLabel,rows:chunks[i],totalSales,totalProfit,showSummary:i===chunks.length-1,pageNum:i+1,totalPages:chunks.length};
   let canvas;
   if(typeof window.html2canvas==="function"){
    const pageEl=buildReportPageElement(options);
    sandbox.replaceChildren(pageEl);
    canvas=await window.html2canvas(pageEl,{scale:2,backgroundColor:"#ffffff",useCORS:true,logging:false});
   }else{
    canvas=renderReportPageCanvasFallback(options);
   }
   if(i>0)pdf.addPage();
   const pageWidth=210,pageHeight=297;
   const imgHeight=Math.min(pageHeight,(canvas.height*pageWidth)/canvas.width);
   pdf.addImage(canvas.toDataURL("image/png"),"PNG",0,0,pageWidth,imgHeight,undefined,"FAST");
  }
  const now=new Date(),month=now.getMonth()+1,year=now.getFullYear();
  const filename=language==="bn"
   ?`মাসিক_রিপোর্ট_${formatPdfNumber(month)}_${formatPdfNumber(year)}.pdf`
   :`Monthly_Report_${month}_${year}.pdf`;
  pdf.save(filename);
 }catch(err){
  alert(t("pdfError")+(err?.message||err));
 }finally{
  sandbox.remove();
  downloadPdfBtn.disabled=false;
 }
});

// Cloud Storage system
function formatCloudBytes(n){
 if(n<1024)return n+" B";
 if(n<1048576)return(n/1024).toFixed(1)+" KB";
 if(n<1073741824)return(n/1048576).toFixed(1)+" MB";
 return(n/1073741824).toFixed(2)+" GB";
}
function setCloudStatus(message){
 const el=$("cloud-status");
 if(!el)return;
 el.hidden=!message;
 el.textContent=message||"";
}
async function cloudHeaders(extra={}){
 const headers={"x-requested-with":"fetch",...extra};
 if(currentUser&&typeof currentUser.getIdToken==="function"){
  headers.authorization="Bearer "+await currentUser.getIdToken();
 }else if(workspaceSessionToken){
  headers.authorization="Bearer "+workspaceSessionToken;
 }
 return headers;
}
async function cloudApi(path,opts={}){
 const headers=await cloudHeaders(opts.headers||{});
 const res=await fetch("/api/cloud/"+path,{...opts,headers});
 const data=await res.json().catch(()=>({}));
 if(res.status===402&&data.subscriptionRequired&&data.subscription){applySubscriptionState(data.subscription,true)}
 if(!res.ok)throw new Error(data.error||"Request failed");
 return data;
}
function cloudFileIcon(mime){
 if(!mime)return"fa-regular fa-file";
 if(mime.startsWith("image/"))return"fa-regular fa-image";
 if(mime.startsWith("video/"))return"fa-solid fa-film";
 if(mime.startsWith("audio/"))return"fa-solid fa-music";
 if(mime==="application/pdf")return"fa-regular fa-file-pdf";
 if(mime.startsWith("text/")||mime.includes("json")||mime.includes("word"))return"fa-regular fa-file-lines";
 return"fa-regular fa-file";
}
function renderCloudBreadcrumbs(){
 const nav=$("cloud-breadcrumb");
 if(!nav)return;
 nav.replaceChildren();
 const rootBtn=document.createElement("button");
 rootBtn.type="button";
 rootBtn.className="cloud-crumb-btn";
 rootBtn.textContent=t("cloudHome");
 rootBtn.onclick=()=>{cloudParentId="";cloudTrail=[];loadCloudStorage()};
 nav.appendChild(rootBtn);
 cloudTrail.forEach((crumb,idx)=>{
  const sep=document.createElement("span");
  sep.textContent="/";
  const b=document.createElement("button");
  b.type="button";
  b.className="cloud-crumb-btn";
  b.textContent=crumb.name;
  b.onclick=()=>{cloudParentId=crumb.id;cloudTrail=cloudTrail.slice(0,idx+1);loadCloudStorage()};
  nav.append(sep,b);
 });
}
function renderCloudItems(){
 const grid=$("cloud-items");
 if(!grid)return;
 grid.replaceChildren();
 const q=($("cloud-search-input")?.value||"").trim().toLowerCase();
 const folders=(cloudCache.folders||[]).filter(f=>!q||f.name.toLowerCase().includes(q));
 const files=(cloudCache.files||[]).filter(f=>!q||f.name.toLowerCase().includes(q));
 if(!folders.length&&!files.length){
  const empty=document.createElement("p");
  empty.className="center";
  empty.style.gridColumn="1 / -1";
  empty.textContent=t("cloudEmptyFolder");
  grid.appendChild(empty);
  return;
 }
 folders.forEach(folder=>{
  const card=document.createElement("article");
  card.className="cloud-item cloud-item-folder";
  const top=document.createElement("div");
  top.className="cloud-item-top";
  top.innerHTML='<div class="cloud-item-icon"><i class="fa-solid fa-folder"></i></div>';
  const meta=document.createElement("div");
  meta.className="cloud-item-meta";
  const name=document.createElement("div");
  name.className="cloud-item-name";
  name.textContent=folder.name;
  const sub=document.createElement("div");
  sub.className="cloud-item-sub";
  sub.textContent=t("cloudFolder");
  meta.append(name,sub);
  top.appendChild(meta);

  const actions=document.createElement("div");
  actions.className="cloud-item-actions";
  const openBtn=document.createElement("button");
  openBtn.type="button";
  openBtn.className="small-btn stock-btn";
  openBtn.textContent=t("cloudOpen");
  openBtn.onclick=e=>{e.stopPropagation();cloudParentId=folder.id;cloudTrail.push({id:folder.id,name:folder.name});loadCloudStorage()};
  const delBtn=document.createElement("button");
  delBtn.type="button";
  delBtn.className="small-btn danger";
  delBtn.textContent=t("delete");
  delBtn.onclick=async e=>{
   e.stopPropagation();
   if(!(await showConfirmDialog(`${folder.name} — ${t("cloudDeleteConfirm")}`,{danger:true})))return;
   try{await cloudApi("folders/"+folder.id,{method:"DELETE"});await loadCloudStorage()}
   catch(err){setCloudStatus(err.message)}
  };
  actions.append(openBtn,delBtn);
  card.append(top,actions);
  card.onclick=()=>{cloudParentId=folder.id;cloudTrail.push({id:folder.id,name:folder.name});loadCloudStorage()};
  grid.appendChild(card);
 });
 files.forEach(file=>{
  const card=document.createElement("article");
  card.className="cloud-item";
  const top=document.createElement("div");
  top.className="cloud-item-top";
  const iconWrap=document.createElement("div");
  iconWrap.className="cloud-item-icon";
  const icon=document.createElement("i");
  icon.className=cloudFileIcon(file.mime_type);
  iconWrap.appendChild(icon);
  const meta=document.createElement("div");
  meta.className="cloud-item-meta";
  const name=document.createElement("div");
  name.className="cloud-item-name";
  name.textContent=file.name;
  const sub=document.createElement("div");
  sub.className="cloud-item-sub";
  sub.textContent=`${formatCloudBytes(file.size)} · ${formatDate(file.created_at)}`;
  meta.append(name,sub);
  top.append(iconWrap,meta);

  const actions=document.createElement("div");
  actions.className="cloud-item-actions";
  const pBtn=document.createElement("button");
  pBtn.type="button";pBtn.className="small-btn stock-btn";pBtn.textContent=t("cloudPreview");
  pBtn.onclick=()=>previewCloudFile(file);
  const dBtn=document.createElement("button");
  dBtn.type="button";dBtn.className="small-btn success";dBtn.textContent=t("cloudDownload");
  dBtn.onclick=()=>downloadCloudFile(file);
  const sBtn=document.createElement("button");
  sBtn.type="button";sBtn.className="small-btn barcode-btn";sBtn.textContent=t("cloudShare");
  sBtn.onclick=()=>shareCloudFile(file);
  const delBtn=document.createElement("button");
  delBtn.type="button";delBtn.className="small-btn danger";delBtn.textContent=t("delete");
  delBtn.onclick=()=>deleteCloudFile(file);
  actions.append(pBtn,dBtn,sBtn,delBtn);
  card.append(top,actions);
  grid.appendChild(card);
 });
}
async function loadCloudStorage(){
 if(!$("page-cloud"))return;
 renderCloudBreadcrumbs();
 try{
  const me=await cloudApi("me");
  $("cloud-owner").textContent=me.user.localMode?t("cloudLocalWorkspace"):(me.user.name||me.user.email||"My Drive");
  $("cloud-usage").textContent=`${formatCloudBytes(me.usedBytes)} / 10 GB`;
  $("cloud-used-bar").style.width=Math.min(100,(me.usedBytes/me.quotaBytes)*100)+"%";
  cloudCache=await cloudApi("files?parent="+encodeURIComponent(cloudParentId));
  renderCloudItems();
 }catch(err){
  setCloudStatus(err.message);
 }
}
async function uploadCloudFiles(fileList){
 const files=[...(fileList||[])];
 if(!files.length){setCloudStatus(t("cloudSelectFile"));return}
 try{
  for(const f of files){
   if(f.size>50*1024*1024){setCloudStatus(`${f.name}: ${t("cloudMaxSize")}`);continue}
   setCloudStatus(t("cloudUploading")+f.name);
   await cloudApi(`upload?name=${encodeURIComponent(f.name)}&parent=${encodeURIComponent(cloudParentId)}&size=${f.size}`,{
    method:"POST",
    headers:{"content-type":f.type||"application/octet-stream"},
    body:f
   });
  }
  if($("cloud-file-input"))$("cloud-file-input").value="";
  setCloudStatus(t("cloudUploadDone"));
  await loadCloudStorage();
 }catch(err){
  setCloudStatus(err.message);
 }
}
async function previewCloudFile(file){
 try{
  const res=await fetch("/api/cloud/preview/"+file.id,{headers:await cloudHeaders()});
  if(!res.ok)throw new Error("Preview failed");
  const blob=await res.blob();
  if(cloudPreviewObjectUrl){URL.revokeObjectURL(cloudPreviewObjectUrl);cloudPreviewObjectUrl=null}
  const url=URL.createObjectURL(blob);
  cloudPreviewObjectUrl=url;
  $("cloud-preview-name").textContent=file.name;
  const body=$("cloud-preview-body");
  body.replaceChildren();
  const mime=file.mime_type||"";
  if(mime.startsWith("image/")){
   const img=document.createElement("img");img.src=url;img.alt=file.name;body.appendChild(img);
  }else if(mime.startsWith("video/")){
   const video=document.createElement("video");video.src=url;video.controls=true;body.appendChild(video);
  }else if(mime.startsWith("audio/")){
   const audio=document.createElement("audio");audio.src=url;audio.controls=true;body.appendChild(audio);
  }else if(mime==="application/pdf"){
   const frame=document.createElement("iframe");frame.src=url;frame.title=file.name;body.appendChild(frame);
  }else if(mime.startsWith("text/")||mime.includes("json")||mime.includes("csv")){
   const pre=document.createElement("pre");pre.textContent=(await blob.text()).slice(0,50000);body.appendChild(pre);
  }else{
   const p=document.createElement("p");p.className="hint";p.textContent=t("cloudNoPreview");body.appendChild(p);
  }
  $("cloud-preview-modal").style.display="flex";
 }catch(err){
  setCloudStatus(err.message);
 }
}
async function downloadCloudFile(file){
 try{
  const res=await fetch("/api/cloud/download/"+file.id,{headers:await cloudHeaders()});
  if(!res.ok)throw new Error("Download failed");
  const url=URL.createObjectURL(await res.blob());
  const a=document.createElement("a");a.href=url;a.download=file.name;a.click();
  URL.revokeObjectURL(url);
 }catch(err){
  setCloudStatus(err.message);
 }
}
async function shareCloudFile(file){
 try{
  const data=await cloudApi("share/"+file.id,{method:"POST"});
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(data.url).catch(()=>{})}
  setCloudStatus(t("cloudShareCopied")+data.url);
 }catch(err){
  setCloudStatus(err.message);
 }
}
async function deleteCloudFile(file){
 if(!(await showConfirmDialog(`${file.name} — ${t("cloudDeleteConfirm")}`,{danger:true})))return;
 try{await cloudApi("delete/"+file.id,{method:"DELETE"});await loadCloudStorage()}
 catch(err){setCloudStatus(err.message)}
}
function closeCloudPreview(){
 const m=$("cloud-preview-modal");
 if(m)m.style.display="none";
 if($("cloud-preview-body"))$("cloud-preview-body").replaceChildren();
 if(cloudPreviewObjectUrl){URL.revokeObjectURL(cloudPreviewObjectUrl);cloudPreviewObjectUrl=null}
}
$("cloud-upload-btn")?.addEventListener("click",()=>uploadCloudFiles($("cloud-file-input")?.files));
$("cloud-folder-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 const input=$("cloud-folder-name"),name=input?.value.trim();
 if(!name)return;
 try{
  await cloudApi("folders",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name,parentId:cloudParentId})});
  input.value="";
  await loadCloudStorage();
 }catch(err){setCloudStatus(err.message)}
});
$("cloud-home-btn")?.addEventListener("click",()=>{cloudParentId="";cloudTrail=[];loadCloudStorage()});
$("cloud-refresh-btn")?.addEventListener("click",()=>{setCloudStatus("");loadCloudStorage()});
$("cloud-search-input")?.addEventListener("input",renderCloudItems);
$("cloud-close-preview")?.addEventListener("click",closeCloudPreview);
window.addEventListener("click",e=>{if(e.target===$("cloud-preview-modal"))closeCloudPreview()});
const cloudDropzone=$("cloud-dropzone");
if(cloudDropzone){
 ["dragenter","dragover"].forEach(evt=>cloudDropzone.addEventListener(evt,e=>{e.preventDefault();cloudDropzone.classList.add("drag-over")}));
 ["dragleave","drop"].forEach(evt=>cloudDropzone.addEventListener(evt,e=>{e.preventDefault();cloudDropzone.classList.remove("drag-over")}));
 cloudDropzone.addEventListener("drop",e=>{if(e.dataTransfer?.files?.length)uploadCloudFiles(e.dataTransfer.files)});
}

function resolveDistrictValue(input){
 const raw=String(input||"").trim().toLowerCase();
 if(!raw)return "";
 const match=bangladeshDistricts.find(d=>d.value===raw||d.bn.toLowerCase()===raw||d.en.toLowerCase()===raw);
 return match?match.value:"";
}
function findProductByNameOrBarcode(queryText){
 const raw=String(queryText||"").trim().toLowerCase();
 if(!raw)return null;
 const normCode=normalizeBarcode(queryText);
 return productsData.find(p=>normalizeBarcode(p.barcode)===normCode||String(p.name||"").toLowerCase()===raw)
  ||productsData.find(p=>String(p.name||"").toLowerCase().includes(raw));
}
function appendActionResultsBox(container,actionResults){
 if(!Array.isArray(actionResults)||!actionResults.length)return;
 const box=document.createElement("div");
 box.className="agent-actions-box";
 actionResults.forEach(res=>{
  const row=document.createElement("div");
  row.className=`agent-action-row ${res.ok?"is-ok":"is-fail"}`;
  const icon=document.createElement("i");
  icon.className=res.ok?"fa-solid fa-circle-check":"fa-solid fa-circle-exclamation";
  const label=document.createElement("span");
  label.textContent=res.text;
  row.append(icon,label);
  box.appendChild(row);
 });
 container.appendChild(box);
}
async function executeSingleWorkspaceAction(action){
 const name=action?.name;
 const args=action?.args&&typeof action.args==="object"?action.args:{};
 const needAuth=()=>{
  if(currentUser&&(db||isWorkspaceMode()))return true;
  throw new Error(t("loginRequired"));
 };
 switch(name){
  case "navigatePage":{
   const page=String(args.page||"").trim();
   if(!$("page-"+page))throw new Error(`Unknown page: ${page}`);
   showPage(page);
   return language==="en"?`Opened ${page}`:`পেজ খোলা হয়েছে: ${page}`;
  }
  case "searchDashboard":{
   const q=String(args.query||"").trim();
   showPage("dashboard");
   if($("search-input"))$("search-input").value=q;
   const lower=q.toLowerCase();
   renderDashboardTable(lower?productsData.filter(p=>(p.name+" "+p.category).toLowerCase().includes(lower)):productsData);
   return q?(language==="en"?`Filtered dashboard for "${q}"`:`"${q}" দিয়ে ড্যাশবোর্ড ফিল্টার করা হয়েছে`):(language==="en"?"Cleared dashboard search":"ড্যাশবোর্ড সার্চ রিসেট করা হয়েছে");
  }
  case "exportMonthlyPdf":{
   const btn=$("download-pdf-btn");
   if(!btn)throw new Error("PDF button unavailable");
   btn.click();
   return language==="en"?"Triggered monthly PDF report":"মাসিক PDF রিপোর্ট তৈরি শুরু হয়েছে";
  }
  case "addProduct":{
   needAuth();
   await onlineSettingsReady;
   const pName=String(args.name||"").trim();
   const category=String(args.category||"").trim()||(args.isElectronics?"ইলেকট্রনিক্স":"General");
   const stock=Math.max(0,Number(args.stock)||0);
   const buyPrice=Math.max(0,Number(args.buyPrice)||0);
   const sellPrice=Math.max(0,Number(args.sellPrice)||0);
   const barcode=normalizeBarcode(args.barcode||"");
   if(!pName)throw new Error("Product name required");
   if(barcode&&productsData.some(p=>normalizeBarcode(p.barcode)===barcode))throw new Error(t("barcodeDuplicate"));
   const product={
    uid:currentUser.uid,name:pName,category,barcode,
    productType:args.isElectronics||isElectronicsProduct({category,name:pName})?"electronics":"general",
    stock,buyPrice,sellPrice,img:"",createdAt:new Date().toISOString()
   };
   const added=await addDoc(collection(db,"products"),product);
   if(onlineEnabled){try{await publishOnlineProduct({id:added.id,...product})}catch{}}
   return language==="en"?`Added product: ${pName}`:`পণ্য যোগ হয়েছে: ${pName}`;
  }
  case "sellProduct":{
   needAuth();
   await onlineSettingsReady;
   const p=findProductByNameOrBarcode(args.productName);
   if(!p)throw new Error(language==="en"?`Product not found: ${args.productName}`:`পণ্য পাওয়া যায়নি: ${args.productName}`);
   const qty=Math.max(1,Math.floor(Number(args.quantity)||1));
   if((+p.stock||0)<qty)throw new Error(t("stockEnded"));
   const method=normalizePaymentMethod(args.paymentMethod||"cash");
   await completeProductSale(p,{
    quantity:qty,paymentMethod:method,
    customerPhone:args.customerPhone||"",trxId:args.trxId||"",dueCustomerName:args.customerName||""
   });
   const mLabel=paymentMethodLabel(method);
   return language==="en"?`Sold ${qty}x ${p.name} via ${mLabel}`:`${p.name} (${qty}টি) বিক্রি সেভ হয়েছে (${mLabel})`;
  }
  case "restockProduct":{
   needAuth();
   await onlineSettingsReady;
   const p=findProductByNameOrBarcode(args.productName);
   if(!p)throw new Error(language==="en"?`Product not found: ${args.productName}`:`পণ্য পাওয়া যায়নি: ${args.productName}`);
   const qty=Number(args.quantity);
   if(!Number.isFinite(qty)||qty<=0)throw new Error(t("invalidStock"));
   const stock=(+p.stock||0)+qty;
   await updateDoc(doc(db,"products",p.id),{stock});
   if(onlineEnabled){try{await publishOnlineProduct({...p,stock})}catch{}}
   return language==="en"?`Added ${qty} stock to ${p.name}`:`${p.name}-এ ${qty}টি স্টক যোগ হয়েছে`;
  }
  case "addComputerService":{
   needAuth();
   const serviceName=String(args.serviceName||"Other").trim();
   const colorType=["color","bw","non"].includes(args.colorType)?args.colorType:"";
   const pages=Math.max(1,Math.floor(Number(args.pages)||1));
   const price=Math.max(0,Number(args.price)||0);
   const details=String(args.details||"").trim();
   const paymentMethod=normalizePaymentMethod(args.paymentMethod||"cash");
   const addedComp=await addDoc(collection(db,"computerServices"),{
    uid:currentUser.uid,name:serviceName,type:colorType,qty:pages,
    details,price,paymentMethod,createdAt:new Date().toISOString()
   });
   if(paymentMethod==="bkash"||paymentMethod==="nagad"){
    try{await recordWalletPayment({method:paymentMethod,customerName:serviceName,phone:"",amount:price,note:details||serviceName,sourceColl:"computerServices",sourceId:addedComp?.id||""})}catch{}
   }
   return language==="en"?`Saved computer service: ${serviceName} (${paymentMethodLabel(paymentMethod)})`:`কম্পিউটার সার্ভিস সেভ হয়েছে: ${serviceName} (${paymentMethodLabel(paymentMethod)})`;
  }
  case "addSchoolStudent":{
   needAuth();
   const schoolName=String(args.schoolName||"").trim();
   const studentName=String(args.studentName||"").trim();
   if(!schoolName||!studentName)throw new Error("School and student name required");
   await addDoc(collection(db,"schoolStudents"),{
    uid:currentUser.uid,schoolName,name:studentName,phone:cleanPhone(String(args.phone||"")),
    className:String(args.className||"").trim(),fee:Math.max(0,Number(args.fee)||0),
    answers:{},createdAt:new Date().toISOString()
   });
   return language==="en"?`Saved student: ${studentName}`:`শিক্ষার্থীর তথ্য সেভ হয়েছে: ${studentName}`;
  }
  case "addSchoolQuestion":{
   needAuth();
   const question=String(args.question||"").trim();
   if(!question)throw new Error("Question required");
   await addDoc(collection(db,"schoolFormQuestions"),{uid:currentUser.uid,question,createdAt:new Date().toISOString()});
   return language==="en"?`Added school form question: ${question}`:`প্রশ্ন যোগ হয়েছে: ${question}`;
  }
  case "addPrintOrder":{
   needAuth();
   const customerName=String(args.customerName||"").trim();
   if(!customerName)throw new Error("Customer name required");
   const phone=cleanPhone(String(args.phone||""));
   const orderType=String(args.orderType||"Print").trim();
   const price=Math.max(0,Number(args.price)||0);
   const paymentMethod=normalizePaymentMethod(args.paymentMethod||"cash");
   const addedPrint=await addDoc(collection(db,"printOrders"),{
    uid:currentUser.uid,name:customerName,phone,
    type:orderType,qty:Math.max(1,Math.floor(Number(args.quantity)||1)),
    price,paymentMethod,createdAt:new Date().toISOString()
   });
   if(paymentMethod==="bkash"||paymentMethod==="nagad"){
    try{await recordWalletPayment({method:paymentMethod,customerName,phone,amount:price,note:orderType,sourceColl:"printOrders",sourceId:addedPrint?.id||""})}catch{}
   }
   return language==="en"?`Saved print order for ${customerName} (${paymentMethodLabel(paymentMethod)})`:`প্রিন্ট অর্ডার সেভ হয়েছে: ${customerName} (${paymentMethodLabel(paymentMethod)})`;
  }
  case "addBkashTransaction":
  case "addNagadTransaction":{
   needAuth();
   const coll=name==="addBkashTransaction"?"bkashTransactions":"nagadTransactions";
   const txType=["cash-in","cash-out","payment","send-money","float"].includes(args.type)?args.type:"cash-in";
   const amount=Math.max(0,Number(args.amount)||0);
   const phone=cleanPhone(String(args.phone||""));
   if(!amount||(txType!=="float"&&!phone))throw new Error("Phone and amount required");
   await addDoc(collection(db,coll),{
    uid:currentUser.uid,name:String(args.customerName||(txType==="float"?t("walletBalanceLoad"):"")).trim(),phone,
    type:txType,amount,note:String(args.note||"").trim(),createdAt:new Date().toISOString()
   });
   const label=name==="addBkashTransaction"?"bKash":"Nagad";
   return language==="en"?`Saved ${label} ৳${amount}`:`${label} লেনদেন (৳${amount}) সেভ হয়েছে`;
  }
  case "addDueRecord":{
   needAuth();
   const customerName=String(args.customerName||"").trim();
   const amount=Math.max(0,Number(args.amount)||0);
   if(!customerName||!amount)throw new Error("Customer name and amount required");
   const status=args.status==="paid"?"paid":"due";
   await addDoc(collection(db,"dueLedger"),{
    uid:currentUser.uid,name:customerName,phone:cleanPhone(String(args.phone||"")),
    amount,status,paymentMethod:status==="paid"?"cash":"due",note:String(args.note||"").trim(),createdAt:new Date().toISOString()
   });
   return language==="en"?`Added due record: ${customerName} (৳${amount})`:`বাকি খাতায় যোগ হয়েছে: ${customerName} (৳${amount})`;
  }
  case "markDuePaid":{
   needAuth();
   const q=String(args.customerName||"").trim().toLowerCase();
   const match=(moduleData.due||[]).find(d=>d.status!=="paid"&&String(d.name||"").toLowerCase().includes(q));
   if(!match)throw new Error(language==="en"?`No unpaid due found for ${args.customerName}`:`বাকি পাওয়া যায়নি: ${args.customerName}`);
   const paymentMethod=normalizePaymentMethod(args.paymentMethod||"cash");
   await updateDoc(doc(db,"dueLedger",match.id),{status:"paid",paymentMethod});
   if(paymentMethod==="bkash"||paymentMethod==="nagad"){
    try{await recordWalletPayment({method:paymentMethod,customerName:match.name,phone:match.phone,amount:+match.amount||0,note:match.note||"Due paid",sourceColl:"dueLedger",sourceId:match.id||""})}catch{}
   }
   return language==="en"?`Marked ${match.name}'s due as paid (${paymentMethodLabel(paymentMethod)})`:`${match.name}-এর বাকি পরিশোধ হিসেবে আপডেট হয়েছে (${paymentMethodLabel(paymentMethod)})`;
  }
  case "viewOnlineProducts":{
   const dVal=resolveDistrictValue(args.district);
   showPage("online-products");
   if(dVal&&$("online-district-filter")){
    $("online-district-filter").value=dVal;
    loadOnlineProducts(dVal);
   }
   return dVal?(language==="en"?`Loaded online products for ${dVal}`:`অনলাইন পণ্য লোড হয়েছে (${dVal})`):(language==="en"?"Opened online products":"অনলাইন পণ্য পেজ খোলা হয়েছে");
  }
  case "lookupBarcode":{
   const code=String(args.code||"").trim();
   if(!code)throw new Error("Barcode code required");
   showPage("barcode");
   if(barcodePriceInput)barcodePriceInput.value=code;
   showBarcodeSearch(code,false);
   return language==="en"?`Looking up barcode ${code}`:`বারকোড খোঁজা হচ্ছে: ${code}`;
  }
  case "controlBarcodeScanner":{
   const act=args.action==="stop"?"stop":"start";
   showPage("barcode");
   if(act==="start")startBarcodeScanner();
   else stopBarcodeScanner();
   return act==="start"?(language==="en"?"Started barcode scanner":"বারকোড স্ক্যানার চালু হয়েছে"):(language==="en"?"Stopped barcode scanner":"বারকোড স্ক্যানার বন্ধ হয়েছে");
  }
  case "findProductPhotos":{
   const q=String(args.query||"").trim();
   if(!q)throw new Error("Query required");
   showPage("product-photos");
   showProductPhotoSearch(q);
   return language==="en"?`Searching product photos for ${q}`:`পণ্যের ছবি খোঁজা হচ্ছে: ${q}`;
  }
  case "controlCloudStorage":{
   const act=String(args.action||"open_home");
   showPage("cloud");
   if(act==="create_folder"){
    const fname=String(args.folderName||"").trim();
    if(!fname)throw new Error("Folder name required");
    await cloudApi("folders",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:fname,parentId:cloudParentId})});
    await loadCloudStorage();
    return language==="en"?`Created cloud folder "${fname}"`:`ক্লাউড ফোল্ডার তৈরি হয়েছে: ${fname}`;
   }
   if(act==="search"){
    const q=String(args.query||"").trim();
    if($("cloud-search-input"))$("cloud-search-input").value=q;
    await loadCloudStorage();
    return language==="en"?`Filtered cloud storage for "${q}"`:`ক্লাউড স্টোরেজে খোঁজা হয়েছে: ${q}`;
   }
   cloudParentId="";cloudTrail=[];
   await loadCloudStorage();
   return language==="en"?"Opened Cloud Storage":"ক্লাউড স্টোরেজ খোলা হয়েছে";
  }
  case "updateAppearance":{
   let changed=[];
   if(["light","dark","night"].includes(args.theme)){
    theme=args.theme;localStorage.setItem("sera-theme",theme);applyTheme();
    changed.push(theme);
   }
   if(["bn","en"].includes(args.language)){
    language=args.language;localStorage.setItem("sera-language",language);applyLanguage();
    changed.push(language);
   }
   return changed.length?(language==="en"?`Updated appearance: ${changed.join(", ")}`:`চেহারা/ভাষা পরিবর্তন হয়েছে: ${changed.join(", ")}`):"No appearance changes";
  }
  case "updateBusinessSettings":{
   needAuth();
   await onlineSettingsReady;
   const bName=args.businessName!==undefined?String(args.businessName):($("business-name")?.value||"");
   const bPhone=args.businessPhone!==undefined?cleanPhone(String(args.businessPhone)):cleanPhone($("business-phone")?.value||"");
   const bAddr=args.businessAddress!==undefined?String(args.businessAddress):($("business-address")?.value||"");
   const bBkash=args.businessBkash!==undefined?cleanPhone(String(args.businessBkash)):shopPaymentSettings.bkash;
   const bBkashType=["Personal","Merchant","Agent"].includes(args.businessBkashType)?args.businessBkashType:shopPaymentSettings.bkashType;
   const bNagad=args.businessNagad!==undefined?cleanPhone(String(args.businessNagad)):shopPaymentSettings.nagad;
   const bNagadType=["Personal","Merchant","Agent"].includes(args.businessNagadType)?args.businessNagadType:shopPaymentSettings.nagadType;
   const nextOnline=typeof args.onlineEnabled==="boolean"?args.onlineEnabled:onlineEnabled;
   const resolvedDist=args.onlineDistrict?resolveDistrictValue(args.onlineDistrict):onlineDistrict;
   if(nextOnline&&!resolvedDist)throw new Error(t("selectBusinessDistrict"));
   await saveBusinessSettings({businessName:bName,businessPhone:bPhone,businessAddress:bAddr,businessBkash:bBkash,businessBkashType:bBkashType,businessNagad:bNagad,businessNagadType:bNagadType,onlineEnabled:nextOnline,onlineDistrict:resolvedDist});
   if(nextOnline)await syncOnlineListings(currentUser.uid,true,resolvedDist);
   else if(onlineEnabled)await syncOnlineListings(currentUser.uid,false,"");
   onlineEnabled=nextOnline;onlineDistrict=resolvedDist;
   shopPaymentSettings={bkash:bBkash,bkashType:bBkashType,nagad:bNagad,nagadType:bNagadType};
   if($("business-name"))$("business-name").value=bName;
   if($("business-phone"))$("business-phone").value=bPhone;
   if($("business-address"))$("business-address").value=bAddr;
   if($("business-bkash"))$("business-bkash").value=bBkash;
   if($("business-bkash-type"))$("business-bkash-type").value=bBkashType;
   if($("business-nagad"))$("business-nagad").value=bNagad;
   if($("business-nagad-type"))$("business-nagad-type").value=bNagadType;
   if($("online-publish-enabled"))$("online-publish-enabled").checked=onlineEnabled;
   if($("online-publish-district")){$("online-publish-district").value=onlineDistrict;$("online-publish-district").disabled=!onlineEnabled}
   updateSellModalWalletInfo();
   return language==="en"?"Updated business settings":"ব্যবসার সেটিং সেভ হয়েছে";
  }
  case "saveJarvisMemory":{
   const note=String(args.note||"").trim();
   if(!note)throw new Error("Memory note required");
   const category=["notes","projects","preferences","reminders"].includes(args.category)?args.category:"notes";
   if(!jarvisMemory.length)loadJarvisMemory();
   jarvisMemory.unshift({category,note:note.slice(0,300)});
   if(jarvisMemory.length>30)jarvisMemory=jarvisMemory.slice(0,30);
   saveJarvisMemoryStore();
   renderJarvisMemory();
   return language==="en"?`Saved to Jarvis memory: ${note}`:`Jarvis মেমোরিতে সেভ হয়েছে: ${note}`;
  }
  case "controlAssistant":{
   const act=String(args.action||"");
   if(act==="open"){
    showPage("ai-agent");
    return language==="en"?"Switched to Jarvis AI":"Jarvis AI খোলা হয়েছে";
   }
   if(act==="voice_on"||act==="voice_off"){
    const on=act==="voice_on";
    jarvisVoiceEnabled=on;
    const sp=$("jarvis-tts-toggle")?.querySelector("span");
    if(sp){sp.dataset.i18n=on?"jarvisVoiceOn":"jarvisVoiceOff";sp.textContent=t(sp.dataset.i18n)}
    if(!on)window.speechSynthesis?.cancel();
    return language==="en"?`Jarvis voice ${on?"enabled":"disabled"}`:`Jarvis ভয়েস ${on?"চালু":"বন্ধ"} করা হয়েছে`;
   }
   if(act==="clear_chat"){
    jarvisHistory=[];renderJarvisMessages();
    return language==="en"?"Cleared Jarvis chat":"Jarvis চ্যাট মুছে ফেলা হয়েছে";
   }
   return "Done";
  }
  default:
   throw new Error(`Unsupported action: ${name}`);
 }
}
async function executeWorkspaceActions(actions){
 const results=[];
 if(!Array.isArray(actions))return results;
 for(const action of actions){
  try{
   const text=await executeSingleWorkspaceAction(action);
   results.push({ok:true,text});
  }catch(err){
   results.push({ok:false,text:err?.message||"Action failed"});
  }
 }
 return results;
}

// AI Agent (Jarvis — Flagship Business & Productivity Co-Pilot)
function loadJarvisMemory(){
 try{
  let parsed=JSON.parse(localStorage.getItem("sera-jarvis-memory")||"null");
  if(!Array.isArray(parsed)){
   const legacy=JSON.parse(localStorage.getItem("sera-reya-memory")||"[]");
   parsed=Array.isArray(legacy)?legacy:[];
   if(parsed.length)localStorage.setItem("sera-jarvis-memory",JSON.stringify(parsed.slice(0,30)));
  }
  jarvisMemory=parsed.filter(x=>x&&typeof x.note==="string");
 }catch{jarvisMemory=[]}
}
function saveJarvisMemoryStore(){
 try{localStorage.setItem("sera-jarvis-memory",JSON.stringify(jarvisMemory.slice(0,30)))}catch{}
}
function renderJarvisMemory(){
 const countEl=$("jarvis-memory-count"),listEl=$("jarvis-memory-list");
 if(countEl)countEl.textContent=String(jarvisMemory.length);
 if(!listEl)return;
 listEl.replaceChildren();
 if(!jarvisMemory.length){
  const empty=document.createElement("span");
  empty.className="hint";
  empty.textContent=t("jarvisMemoryEmpty");
  listEl.appendChild(empty);
  return;
 }
 jarvisMemory.forEach((item,idx)=>{
  const chip=document.createElement("div");
  chip.className="jarvis-memory-item";
  const cat=document.createElement("span");
  cat.className="jarvis-memory-cat";
  cat.textContent=item.category||"notes";
  const txt=document.createElement("span");
  txt.textContent=item.note;
  const del=document.createElement("button");
  del.type="button";
  del.className="jarvis-copy-btn";
  del.textContent="✕";
  del.onclick=()=>{
   jarvisMemory.splice(idx,1);
   saveJarvisMemoryStore();
   renderJarvisMemory();
  };
  chip.append(cat,txt,del);
  listEl.appendChild(chip);
 });
}
function updateJarvisAttachmentChip(){
 const chip=$("jarvis-file-chip"),nameEl=$("jarvis-file-name");
 if(!chip||!nameEl)return;
 if(!jarvisAttachment){chip.hidden=true;nameEl.textContent="";return}
 chip.hidden=false;
 nameEl.textContent=jarvisAttachment.name;
}
function updateJarvisLiveBar(){
 const bar=$("jarvis-live-bar");
 if(!bar)return;
 const totalSales=salesData.reduce((sum,s)=>sum+(+s.sellPrice||0),0);
 const totalDue=(moduleData.due||[]).filter(d=>d.status!=="paid").reduce((sum,d)=>sum+(+d.amount||0),0);
 const bAcct=currentUser?calculateWalletAccounting("bkash",buildMergedWalletTransactions("bkash")):{currentBalance:0};
 const nAcct=currentUser?calculateWalletAccounting("nagad",buildMergedWalletTransactions("nagad")):{currentBalance:0};
 const pills=[
  {label:t("jarvisLiveProducts"),value:String(productsData.length)},
  {label:t("jarvisLiveSales"),value:"৳"+totalSales},
  {label:t("jarvisLiveDue"),value:"৳"+totalDue},
  {label:t("jarvisLiveBkash"),value:"৳"+bAcct.currentBalance},
  {label:t("jarvisLiveNagad"),value:"৳"+nAcct.currentBalance}
 ];
 bar.replaceChildren();
 pills.forEach(p=>{
  const el=document.createElement("span");
  el.className="jarvis-live-pill";
  const lbl=document.createElement("span");
  lbl.textContent=p.label+":";
  const val=document.createElement("strong");
  val.textContent=p.value;
  el.append(lbl,val);
  bar.appendChild(el);
 });
}
function appendFormattedInlineText(parent,line){
 const regex=/(\*\*[^*]+\*\*|`[^`]+`)/g;
 let lastIdx=0,match;
 while((match=regex.exec(line))!==null){
  if(match.index>lastIdx){
   parent.appendChild(document.createTextNode(line.slice(lastIdx,match.index)));
  }
  const token=match[0];
  if(token.startsWith("**")){
   const strong=document.createElement("strong");
   strong.textContent=token.slice(2,-2);
   parent.appendChild(strong);
  }else if(token.startsWith("`")){
   const code=document.createElement("code");
   code.textContent=token.slice(1,-1);
   parent.appendChild(code);
  }
  lastIdx=regex.lastIndex;
 }
 if(lastIdx<line.length){
  parent.appendChild(document.createTextNode(line.slice(lastIdx)));
 }
}
function formatJarvisReplyDom(container,text){
 const lines=String(text||"").split(/\r?\n/);
 let currentList=null;
 const flushList=()=>{currentList=null};
 for(const rawLine of lines){
  const line=rawLine.trimEnd();
  const trimmed=line.trim();
  if(!trimmed){flushList();continue}
  if(/^#{1,4}\s+/.test(trimmed)){
   flushList();
   const h4=document.createElement("h4");
   h4.textContent=trimmed.replace(/^#{1,4}\s+/,"");
   container.appendChild(h4);
  }else if(/^([-*•]|\d+\.)\s+/.test(trimmed)){
   if(!currentList){
    currentList=document.createElement("ul");
    container.appendChild(currentList);
   }
   const li=document.createElement("li");
   appendFormattedInlineText(li,trimmed.replace(/^([-*•]|\d+\.)\s+/,""));
   currentList.appendChild(li);
  }else{
   flushList();
   const p=document.createElement("p");
   appendFormattedInlineText(p,trimmed);
   container.appendChild(p);
  }
 }
 if(!container.childNodes.length)container.textContent=String(text||"");
}
function buildJarvisContext(){
 const lowStock=productsData.filter(p=>(+p.stock||0)<=5).slice(0,10).map(p=>({name:p.name,stock:+p.stock||0,sellPrice:+p.sellPrice||0}));
 const dues=(moduleData.due||[]).filter(d=>d.status!=="paid");
 const totalDue=dues.reduce((sum,d)=>sum+(+d.amount||0),0);
 const totalSales=salesData.reduce((sum,s)=>sum+(+s.sellPrice||0),0);
 const totalProfit=salesData.reduce((sum,s)=>sum+(+s.profit||0),0);
 const cashSalesTotal=salesData.filter(s=>normalizePaymentMethod(s.paymentMethod||"cash")==="cash").reduce((sum,s)=>sum+(+s.sellPrice||0),0);
 const bkashSalesTotal=salesData.filter(s=>normalizePaymentMethod(s.paymentMethod||"cash")==="bkash").reduce((sum,s)=>sum+(+s.sellPrice||0),0);
 const nagadSalesTotal=salesData.filter(s=>normalizePaymentMethod(s.paymentMethod||"cash")==="nagad").reduce((sum,s)=>sum+(+s.sellPrice||0),0);
 const bMerged=currentUser?buildMergedWalletTransactions("bkash"):[];
 const nMerged=currentUser?buildMergedWalletTransactions("nagad"):[];
 const bAcct=currentUser?calculateWalletAccounting("bkash",bMerged):{openingBalance:0,totalCashIn:0,totalCashOut:0,totalPayment:0,totalSendMoney:0,totalFloat:0,currentBalance:0,totalCommission:0,commRate:4.1};
 const nAcct=currentUser?calculateWalletAccounting("nagad",nMerged):{openingBalance:0,totalCashIn:0,totalCashOut:0,totalPayment:0,totalSendMoney:0,totalFloat:0,currentBalance:0,totalCommission:0,commRate:4.1};
 const activePage=document.querySelector(".page.active")?.id?.replace(/^page-/,"")||"dashboard";
 return {
  signedIn:Boolean(currentUser),
  activePage,
  theme,
  language,
  onlineEnabled,
  onlineDistrict,
  businessName:$("business-name")?.value.trim()||"",
  shopPaymentSettings,
  productsCount:productsData.length,
  productsSample:productsData.slice(0,20).map(p=>({name:p.name,category:p.category,stock:+p.stock||0,sellPrice:+p.sellPrice||0,barcode:p.barcode||""})),
  totalStock:productsData.reduce((sum,p)=>sum+(+p.stock||0),0),
  lowStockProducts:lowStock,
  salesCount:salesData.length,
  totalSales,
  cashSalesTotal,
  bkashSalesTotal,
  nagadSalesTotal,
  bkashBalance:bAcct.currentBalance,
  bkashCommission:bAcct.totalCommission,
  bkashAudit:{...bAcct,txCount:bMerged.length,recent:bMerged.slice(0,8).map(tx=>({type:tx.type,amount:+tx.amount||0,name:tx.name||"",source:tx.source||"agent",createdAt:tx.createdAt||""}))},
  nagadBalance:nAcct.currentBalance,
  nagadCommission:nAcct.totalCommission,
  nagadAudit:{...nAcct,txCount:nMerged.length,recent:nMerged.slice(0,8).map(tx=>({type:tx.type,amount:+tx.amount||0,name:tx.name||"",source:tx.source||"agent",createdAt:tx.createdAt||""}))},
  totalProfit,
  unpaidDueCount:dues.length,
  totalDue,
  dueSamples:dues.slice(0,12).map(d=>({name:d.name,amount:+d.amount||0})),
  computerServicesCount:(moduleData.computerServices||[]).length,
  schoolStudentsCount:(moduleData.schoolStudents||[]).length,
  printOrdersCount:(moduleData.printOrders||[]).length,
  bkashCount:(moduleData.bkash||[]).length,
  nagadCount:(moduleData.nagad||[]).length,
  cloudItemsInCurrentFolder:(cloudCache.files||[]).length+(cloudCache.folders||[]).length
 };
}
function renderJarvisMessages(){
 const box=$("jarvis-messages");
 if(!box)return;
 box.replaceChildren();
 if(!jarvisHistory.length){
  const welcome=document.createElement("article");
  welcome.className="jarvis-msg jarvis-msg-bot";
  const meta=document.createElement("div");
  meta.className="jarvis-msg-meta";
  meta.textContent="JARVIS";
  const body=document.createElement("div");
  body.className="jarvis-msg-body";
  formatJarvisReplyDom(body,t("jarvisWelcome"));
  welcome.append(meta,body);
  box.appendChild(welcome);
  return;
 }
 jarvisHistory.forEach(msg=>{
  const item=document.createElement("article");
  item.className=`jarvis-msg ${msg.role==="user"?"jarvis-msg-user":`jarvis-msg-bot${msg.isError?" is-error":""}`}`;
  const meta=document.createElement("div");
  meta.className="jarvis-msg-meta";
  const who=document.createElement("span");
  who.textContent=msg.role==="user"?t("jarvisYou"):(msg.providerLabel?`JARVIS · ${msg.providerLabel}`:"JARVIS");
  meta.appendChild(who);
  if(msg.role==="model"&&msg.text){
   const copyBtn=document.createElement("button");
   copyBtn.type="button";
   copyBtn.className="jarvis-copy-btn";
   copyBtn.textContent=t("jarvisCopy");
   copyBtn.onclick=async()=>{
    await navigator.clipboard?.writeText(msg.text).catch(()=>{});
    copyBtn.textContent=t("jarvisCopied");
    setTimeout(()=>{copyBtn.textContent=t("jarvisCopy")},1400);
   };
   meta.appendChild(copyBtn);
  }
  const body=document.createElement("div");
  body.className="jarvis-msg-body";
  if(msg.role==="user"){
   body.textContent=msg.attachmentName?`📎 ${msg.attachmentName}\n${msg.text}`:msg.text;
  }else{
   formatJarvisReplyDom(body,msg.text);
  }
  item.append(meta,body);
  if(Array.isArray(msg.sources)&&msg.sources.length){
   const srcWrap=document.createElement("div");
   srcWrap.className="jarvis-sources";
   msg.sources.slice(0,6).forEach(s=>{
    if(!s||typeof s.url!=="string"||!/^https?:\/\//i.test(s.url))return;
    const link=document.createElement("a");
    link.className="jarvis-source-link";
    link.href=s.url;
    link.target="_blank";
    link.rel="noopener noreferrer";
    link.textContent=s.title||s.url;
    srcWrap.appendChild(link);
   });
   if(srcWrap.childNodes.length)item.appendChild(srcWrap);
  }
  appendActionResultsBox(item,msg.actionResults);
  box.appendChild(item);
 });
 box.scrollTop=box.scrollHeight;
}
function speakJarvisText(text){
 if(!jarvisVoiceEnabled||!window.speechSynthesis||!text)return;
 try{
  window.speechSynthesis.cancel();
  const utter=new SpeechSynthesisUtterance(text.slice(0,800));
  utter.lang=language==="en"?"en-US":"bn-BD";
  window.speechSynthesis.speak(utter);
 }catch{}
}
async function sendJarvisMessage(rawText){
 const message=String(rawText||"").trim();
 const attachment=jarvisAttachment;
 if((!message&&!attachment)||jarvisSending)return;
 jarvisSending=true;
 const input=$("jarvis-input"),sendBtn=$("jarvis-send-btn"),box=$("jarvis-messages");
 const priorHistory=jarvisHistory.filter(item=>!item.isError).slice(-12).map(({role,text})=>({role,text}));
 jarvisHistory.push({role:"user",text:message||(language==="en"?"(File attached)":"(ফাইল সংযুক্ত করা হয়েছে)"),attachmentName:attachment?.name||""});
 renderJarvisMessages();
 if(input)input.value="";
 jarvisAttachment=null;
 if($("jarvis-file-input"))$("jarvis-file-input").value="";
 updateJarvisAttachmentChip();
 if(sendBtn)sendBtn.disabled=true;

 const typing=document.createElement("article");
 typing.className="jarvis-msg jarvis-msg-bot";
 typing.textContent=t("jarvisThinking");
 box?.appendChild(typing);
 if(box)box.scrollTop=box.scrollHeight;

 try{
  const headers=await subAuthHeaders({"content-type":"application/json"});
  const res=await fetch("/api/ai-agent/chat",{
   method:"POST",
   headers,
   body:JSON.stringify({
    message,
    history:priorHistory,
    memory:jarvisMemory,
    language,
    useSearch:jarvisSearchEnabled,
    attachment,
    context:buildJarvisContext()
   })
  });
  const rawBody=await res.text();
  let data=null;
  try{data=JSON.parse(rawBody)}catch{}
  if(res.status===402&&data?.subscriptionRequired&&data?.subscription){applySubscriptionState(data.subscription,true)}
  if(!res.ok)throw new Error(data?.error||rawBody.slice(0,180)||`HTTP ${res.status}`);
  if(!data||typeof data!=="object")throw new Error(language==="en"?"Invalid response from Jarvis server.":"Jarvis সার্ভার থেকে সঠিক উত্তর পাওয়া যায়নি।");
  const reply=String(data.reply||"").trim();
  const actions=Array.isArray(data.actions)?data.actions:[];
  if(!reply&&!actions.length)throw new Error(data.error||(language==="en"?"Jarvis returned an empty reply. Please try again.":"Jarvis কোনো উত্তর দেয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।"));
  const actionResults=await executeWorkspaceActions(actions);
  jarvisHistory.push({role:"model",text:reply||(language==="en"?"Action completed.":"নির্দেশনা সম্পন্ন হয়েছে।"),providerLabel:data.providerLabel||"",sources:Array.isArray(data.sources)?data.sources:[],actionResults});
  renderJarvisMessages();
  updateJarvisLiveBar();
  speakJarvisText(reply);
 }catch(err){
  const errMsg=String(err?.message||"").trim()||(language==="en"?"Request failed.":"অনুরোধ সম্পন্ন হয়নি।");
  jarvisHistory.push({role:"model",text:`⚠️ ${errMsg}`,isError:true});
  renderJarvisMessages();
 }finally{
  jarvisSending=false;
  if(sendBtn)sendBtn.disabled=false;
  input?.focus();
 }
}
function initJarvisView(){
 if(!jarvisInitialized){
  jarvisInitialized=true;
  loadJarvisMemory();
  renderJarvisMemory();
  renderJarvisMessages();
 }
 updateJarvisLiveBar();
}
$("jarvis-form")?.addEventListener("submit",e=>{
 e.preventDefault();
 sendJarvisMessage($("jarvis-input")?.value);
});
$("jarvis-quick-prompts")?.addEventListener("click",e=>{
 const btn=e.target.closest("[data-prompt-key]");
 if(!btn)return;
 sendJarvisMessage(t(btn.dataset.promptKey));
});
$("jarvis-clear-btn")?.addEventListener("click",()=>{
 jarvisHistory=[];
 window.speechSynthesis?.cancel();
 renderJarvisMessages();
});
$("jarvis-search-toggle")?.addEventListener("click",()=>{
 jarvisSearchEnabled=!jarvisSearchEnabled;
 const btn=$("jarvis-search-toggle"),span=btn?.querySelector("span");
 btn?.classList.toggle("jarvis-toggle-active",jarvisSearchEnabled);
 if(span){
  span.dataset.i18n=jarvisSearchEnabled?"jarvisSearchOn":"jarvisSearchOff";
  span.textContent=t(span.dataset.i18n);
 }
});
$("jarvis-memory-toggle")?.addEventListener("click",()=>{
 const panel=$("jarvis-memory-panel");
 if(!panel)return;
 if(!jarvisInitialized){loadJarvisMemory();renderJarvisMemory();jarvisInitialized=true}
 panel.hidden=!panel.hidden;
});
$("jarvis-memory-form")?.addEventListener("submit",e=>{
 e.preventDefault();
 const note=$("jarvis-memory-text")?.value.trim();
 const category=$("jarvis-memory-category")?.value||"notes";
 if(!note)return;
 jarvisMemory.unshift({category,note:note.slice(0,300)});
 if(jarvisMemory.length>30)jarvisMemory=jarvisMemory.slice(0,30);
 saveJarvisMemoryStore();
 if($("jarvis-memory-text"))$("jarvis-memory-text").value="";
 renderJarvisMemory();
});
$("jarvis-attach-btn")?.addEventListener("click",()=>$("jarvis-file-input")?.click());
$("jarvis-file-remove")?.addEventListener("click",()=>{
 jarvisAttachment=null;
 if($("jarvis-file-input"))$("jarvis-file-input").value="";
 updateJarvisAttachmentChip();
});
$("jarvis-file-input")?.addEventListener("change",async e=>{
 const file=e.target.files?.[0];
 if(!file)return;
 if(file.size>6*1024*1024){
  alert(t("jarvisFileTooLarge"));
  e.target.value="";
  return;
 }
 const ext=file.name.split(".").pop()?.toLowerCase()||"";
 const isText=file.type.startsWith("text/")||["txt","md","csv","json","js","ts","py","html","css"].includes(ext);
 try{
  if(isText){
   const textContent=await file.text();
   jarvisAttachment={name:file.name,mimeType:file.type||"text/plain",textContent:textContent.slice(0,30000)};
  }else{
   const dataUrl=await convertBase64(file);
   const comma=String(dataUrl).indexOf(",");
   const dataBase64=comma>=0?String(dataUrl).slice(comma+1):"";
   jarvisAttachment={name:file.name,mimeType:file.type||"application/octet-stream",dataBase64};
  }
  updateJarvisAttachmentChip();
 }catch(err){
  alert(err?.message||"Could not read file");
 }
});
$("jarvis-tts-toggle")?.addEventListener("click",()=>{
 jarvisVoiceEnabled=!jarvisVoiceEnabled;
 const span=$("jarvis-tts-toggle")?.querySelector("span");
 if(span){
  span.dataset.i18n=jarvisVoiceEnabled?"jarvisVoiceOn":"jarvisVoiceOff";
  span.textContent=t(span.dataset.i18n);
 }
 if(!jarvisVoiceEnabled)window.speechSynthesis?.cancel();
});
$("jarvis-mic-btn")?.addEventListener("click",()=>{
 const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SpeechRecognition){alert(t("jarvisVoiceUnsupported"));return}
 const micBtn=$("jarvis-mic-btn");
 if(jarvisRecognition){
  jarvisRecognition.stop();
  jarvisRecognition=null;
  micBtn?.classList.remove("jarvis-mic-active");
  return;
 }
 const rec=new SpeechRecognition();
 rec.lang=language==="en"?"en-US":"bn-BD";
 rec.interimResults=false;
 rec.maxAlternatives=1;
 jarvisRecognition=rec;
 micBtn?.classList.add("jarvis-mic-active");
 rec.onresult=event=>{
  const transcript=event.results?.[0]?.[0]?.transcript;
  if(transcript&&$("jarvis-input")){
   $("jarvis-input").value=transcript;
   sendJarvisMessage(transcript);
  }
 };
 rec.onend=()=>{jarvisRecognition=null;micBtn?.classList.remove("jarvis-mic-active")};
 rec.onerror=()=>{jarvisRecognition=null;micBtn?.classList.remove("jarvis-mic-active")};
 rec.start();
});

// Site Controls Banner & Admin Panel
function applySiteBanner(){
 const banner=$("site-notice-banner"),textEl=$("site-notice-banner-text");
 if(!banner||!textEl)return;
 const cfg=siteConfigState||{};
 banner.classList.remove("is-info","is-success","is-warning");
 if(cfg.maintenanceEnabled){
  banner.classList.add("is-warning");
  textEl.textContent=cfg.maintenanceMessage||t("adminMaintenanceDefault");
  banner.hidden=false;
  return;
 }
 if(cfg.noticeEnabled&&cfg.noticeText){
  const tone=["info","success","warning"].includes(cfg.noticeTone)?cfg.noticeTone:"info";
  banner.classList.add(`is-${tone}`);
  textEl.textContent=cfg.noticeText;
  banner.hidden=false;
  return;
 }
 banner.hidden=true;
 textEl.textContent="";
}
async function loadPublicSiteConfig(){
 try{
  const res=await fetch("/api/site-config");
  if(!res.ok)return;
  const data=await res.json();
  if(data&&data.settings){
   siteConfigState={...siteConfigState,...data.settings};
   applySiteBanner();
  }
 }catch{}
}
async function adminApi(path,opts={}){
 const headers={"x-requested-with":"fetch",...(opts.headers||{})};
 if(adminSessionToken)headers["x-admin-token"]=adminSessionToken;
 if(currentUser&&typeof currentUser.getIdToken==="function"){
  try{headers.authorization="Bearer "+await currentUser.getIdToken()}catch{}
 }
 const res=await fetch("/api/admin/"+path,{...opts,headers});
 const data=await res.json().catch(()=>({}));
 if(!res.ok){
  const err=new Error(data.error||"Request failed");
  err.status=res.status;
  throw err;
 }
 return data;
}
function setAdminAuthStatus(msg){
 const el=$("admin-auth-status");
 if(!el)return;
 el.hidden=!msg;
 el.textContent=msg||"";
}
function renderAdminBusinessStats(){
 const pEl=$("admin-biz-products"),sEl=$("admin-biz-sales"),prEl=$("admin-biz-profit"),dEl=$("admin-biz-due"),lowEl=$("admin-low-stock-list");
 if(!pEl)return;
 const totalSales=salesData.reduce((sum,s)=>sum+(+s.sellPrice||0),0);
 const totalProfit=salesData.reduce((sum,s)=>sum+(+s.profit||0),0);
 const totalDue=(moduleData.due||[]).filter(d=>d.status!=="paid").reduce((sum,d)=>sum+(+d.amount||0),0);
 pEl.textContent=String(productsData.length);
 if(sEl)sEl.textContent="৳"+totalSales;
 if(prEl)prEl.textContent="৳"+totalProfit;
 if(dEl)dEl.textContent="৳"+totalDue;
 if(lowEl){
  const low=productsData.filter(p=>(+p.stock||0)<=5);
  lowEl.textContent=low.length
   ?low.slice(0,12).map(p=>`${p.name} (${+p.stock||0})`).join(" · ")
   :t("adminNoLowStock");
 }
}
function renderAdminOverview(data){
 if(!data)return;
 adminOverviewCache=data;
 const c=data.cloud||{},sys=data.system||{},st=data.settings||{};
 siteConfigState={...siteConfigState,...st};
 applySiteBanner();
 if($("admin-kpi-users"))$("admin-kpi-users").textContent=String((c.users||[]).length);
 if($("admin-kpi-folders"))$("admin-kpi-folders").textContent=`${c.totalFolders||0} Folders`;
 if($("admin-kpi-storage"))$("admin-kpi-storage").textContent=`${formatCloudBytes(c.usedBytes||0)} / 10 GB`;
 if($("admin-kpi-files"))$("admin-kpi-files").textContent=`${c.totalFiles||0} ${t("adminFilesLabel")}`;
 if($("admin-kpi-shares"))$("admin-kpi-shares").textContent=String(c.activeShares||0);
 if($("admin-kpi-uptime"))$("admin-kpi-uptime").textContent=`Uptime: ${Math.floor((sys.uptimeSeconds||0)/60)}m ${(sys.uptimeSeconds||0)%60}s`;
 if($("admin-kpi-services"))$("admin-kpi-services").textContent=sys.geminiConfigured?`Gemini: ${t("adminActive")}`:`Gemini: ${t("adminDisabled")}`;
 if($("admin-kpi-auth"))$("admin-kpi-auth").textContent=sys.firebaseConfigured?`Firebase: ${t("adminActive")}`:"Local Mode";

 if($("admin-notice-enabled"))$("admin-notice-enabled").checked=Boolean(st.noticeEnabled);
 if($("admin-notice-text"))$("admin-notice-text").value=st.noticeText||"";
 if($("admin-notice-tone"))$("admin-notice-tone").value=["info","success","warning"].includes(st.noticeTone)?st.noticeTone:"info";
 if($("admin-maintenance-enabled"))$("admin-maintenance-enabled").checked=Boolean(st.maintenanceEnabled);
 if($("admin-maintenance-msg"))$("admin-maintenance-msg").value=st.maintenanceMessage||"";
 if($("admin-enable-cloud"))$("admin-enable-cloud").checked=st.enableCloudUploads!==false;
 if($("admin-enable-ai"))$("admin-enable-ai").checked=st.enableAiAgents!==false;
 if($("admin-enable-online"))$("admin-enable-online").checked=st.enableOnlineCatalog!==false;
 if($("admin-support-phone"))$("admin-support-phone").value=st.supportPhone||"";
 if($("admin-support-email"))$("admin-support-email").value=st.supportEmail||"";
 if($("admin-sub-enabled"))$("admin-sub-enabled").checked=st.subscriptionEnabled!==false;
 if($("admin-sub-trial-days"))$("admin-sub-trial-days").value=String(st.subscriptionTrialDays||7);
 if($("admin-sub-price"))$("admin-sub-price").value=String(st.subscriptionWeeklyPrice||200);
 if($("admin-sub-bkash"))$("admin-sub-bkash").value=st.subscriptionBkashNumber||"";
 if($("admin-sub-bkash-type"))$("admin-sub-bkash-type").value=["Personal","Merchant","Agent"].includes(st.subscriptionBkashType)?st.subscriptionBkashType:"Personal";
 if($("admin-sub-nagad"))$("admin-sub-nagad").value=st.subscriptionNagadNumber||"";
 if($("admin-sub-nagad-type"))$("admin-sub-nagad-type").value=["Personal","Merchant","Agent"].includes(st.subscriptionNagadType)?st.subscriptionNagadType:"Personal";
 if($("admin-passcode-change-wrap"))$("admin-passcode-change-wrap").hidden=Boolean(sys.envPasscodeConfigured);

 renderAdminBusinessStats();

 const usersEl=$("admin-cloud-users");
 if(usersEl){
  const users=c.users||[];
  usersEl.innerHTML=users.length
   ?`<table class="data-table"><thead><tr><th>${t("adminOwnerCol")}</th><th>${t("adminFilesLabel")}</th><th>${t("adminSizeCol")}</th><th>${t("date")}</th></tr></thead><tbody>${users.map(u=>`<tr><td>${escapeHtml(u.owner_uid)}</td><td>${u.files}</td><td>${formatCloudBytes(u.bytes||0)}</td><td>${formatDate(u.last_upload)}</td></tr>`).join("")}</tbody></table>`
   :`<p class="center">${t("noRecords")}</p>`;
 }

 const filesEl=$("admin-cloud-files");
 if(filesEl){
  const files=c.files||[];
  filesEl.innerHTML=files.length
   ?`<table class="data-table"><thead><tr><th>${t("fileName")}</th><th>${t("adminOwnerCol")}</th><th>${t("adminSizeCol")}</th><th>${t("date")}</th><th>${t("adminActionCol")}</th></tr></thead><tbody>${files.map(f=>`<tr><td>${escapeHtml(f.name)}</td><td>${escapeHtml(f.owner_uid)}</td><td>${formatCloudBytes(f.size||0)}</td><td>${formatDate(f.created_at)}</td><td><button type="button" class="small-btn danger admin-del-file-btn" data-file-id="${escapeHtml(f.id)}">${t("delete")}</button></td></tr>`).join("")}</tbody></table>`
   :`<p class="center">${t("noRecords")}</p>`;
 }

 const sharesEl=$("admin-cloud-shares");
 if(sharesEl){
  const shares=c.shares||[];
  sharesEl.innerHTML=shares.length
   ?`<table class="data-table"><thead><tr><th>${t("fileName")}</th><th>${t("adminOwnerCol")}</th><th>${t("adminExpiryCol")}</th><th>${t("adminActionCol")}</th></tr></thead><tbody>${shares.map(s=>`<tr><td>${escapeHtml(s.fileName)}</td><td>${escapeHtml(s.owner_uid)}</td><td>${formatDate(s.expiresAt)}</td><td><button type="button" class="small-btn danger admin-revoke-share-btn" data-share-token="${escapeHtml(s.token)}">${t("adminRevokeBtn")}</button></td></tr>`).join("")}</tbody></table>`
   :`<p class="center">${t("adminNoShares")}</p>`;
 }

 const auditEl=$("admin-audit-list");
 if(auditEl){
  const logs=data.auditLogs||[];
  auditEl.innerHTML=logs.length
   ?`<table class="data-table"><thead><tr><th>${t("date")}</th><th>${t("adminActionCol")}</th><th>${t("name")}</th><th>${t("adminDetailsCol")}</th></tr></thead><tbody>${logs.map(l=>`<tr><td>${formatDate(l.createdAt)}</td><td>${escapeHtml(l.action)}</td><td>${escapeHtml(l.actor)}</td><td>${escapeHtml(l.details||"")}</td></tr>`).join("")}</tbody></table>`
   :`<p class="center">${t("adminNoLogs")}</p>`;
 }

 renderAdminSubscriptions(data.subscriptions||{});
}
async function loadAdminPanel(){
 if(!$("page-admin"))return;
 setAdminAuthStatus("");
 try{
  const status=await adminApi("status");
  adminPanelStatus=status;
  const authCard=$("admin-auth-card"),dash=$("admin-dashboard"),actions=$("admin-head-actions");
  if(status.authenticated){
   if(authCard)authCard.hidden=true;
   if(dash)dash.hidden=false;
   if(actions)actions.hidden=false;
   if($("admin-actor-label"))$("admin-actor-label").textContent=status.actor||"Admin";
   const overview=await adminApi("overview");
   renderAdminOverview(overview);
   return;
  }
  if(authCard)authCard.hidden=false;
  if(dash)dash.hidden=true;
  if(actions)actions.hidden=true;
  const setupForm=$("admin-setup-form"),loginForm=$("admin-login-form"),fbWrap=$("admin-firebase-unlock-wrap"),gWrap=$("admin-google-signin-wrap"),gNote=$("admin-google-account-note"),gBtn=$("admin-google-signin-btn");
  const head=$("admin-auth-heading"),desc=$("admin-auth-desc");
  if(status.needsSetup){
   if(head)head.textContent=t("adminSetupTitle");
   if(desc)desc.textContent=t("adminSetupHint");
   if(setupForm)setupForm.hidden=false;
   if(loginForm)loginForm.hidden=true;
  }else{
   if(head)head.textContent=t("adminLoginTitle");
   if(desc)desc.textContent=t("adminLoginHint");
   if(setupForm)setupForm.hidden=true;
   if(loginForm)loginForm.hidden=false;
  }
  const userEmail=(currentUser?.email||"").toLowerCase();
  const isConfiguredAdmin=Boolean(status.firebaseConfigured&&userEmail&&userEmail===status.configuredAdminEmail);
  if(fbWrap)fbWrap.hidden=!isConfiguredAdmin;
  if(gWrap){
   const showSignIn=Boolean(status.firebaseConfigured&&!isConfiguredAdmin);
   gWrap.hidden=!showSignIn;
   if(showSignIn){
    if(gNote){
     gNote.textContent=userEmail
      ?t("adminWrongGmailHint").replace("{current}",currentUser.email).replace("{expected}",status.configuredAdminEmail||"")
      :`${t("adminNeedGmailHint")} ${status.configuredAdminEmail||""}`;
    }
    const gBtnSpan=gBtn?.querySelector("span");
    if(gBtnSpan)gBtnSpan.textContent=userEmail?t("adminSwitchGoogle"):t("adminSignInGoogle");
   }
  }
 }catch(err){
  setAdminAuthStatus(err.message);
 }
}
$("admin-setup-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 setAdminAuthStatus("");
 const pass=$("admin-setup-pass")?.value||"",confirmPass=$("admin-setup-confirm")?.value||"";
 if(pass.length<6){setAdminAuthStatus(t("adminPassTooShort"));return}
 if(pass!==confirmPass){setAdminAuthStatus(t("adminPassMismatch"));return}
 const btn=$("admin-setup-btn");
 if(btn)btn.disabled=true;
 try{
  const res=await fetch("/api/admin/setup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({passcode:pass})});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||"Setup failed");
  adminSessionToken=data.token||"";
  e.target.reset();
  await loadAdminPanel();
 }catch(err){
  setAdminAuthStatus(err.message);
 }finally{
  if(btn)btn.disabled=false;
 }
});
$("admin-login-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 setAdminAuthStatus("");
 const pass=$("admin-login-pass")?.value||"";
 const btn=$("admin-login-btn");
 if(btn)btn.disabled=true;
 try{
  const res=await fetch("/api/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({passcode:pass})});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||"Login failed");
  adminSessionToken=data.token||"";
  e.target.reset();
  await loadAdminPanel();
 }catch(err){
  setAdminAuthStatus(err.message);
 }finally{
  if(btn)btn.disabled=false;
 }
});
$("admin-firebase-unlock-btn")?.addEventListener("click",()=>{loadAdminPanel()});
$("admin-google-signin-btn")?.addEventListener("click",()=>triggerGoogleLogin(false));
$("admin-refresh-btn")?.addEventListener("click",()=>{loadAdminPanel()});
$("admin-lock-btn")?.addEventListener("click",async()=>{
 try{await adminApi("logout",{method:"POST"})}catch{}
 adminSessionToken="";adminOverviewCache=null;
 await loadAdminPanel();
});
$("admin-site-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 const statusEl=$("admin-settings-status");
 if(statusEl)statusEl.textContent="";
 try{
  const payload={
   noticeEnabled:Boolean($("admin-notice-enabled")?.checked),
   noticeText:$("admin-notice-text")?.value||"",
   noticeTone:$("admin-notice-tone")?.value||"info",
   maintenanceEnabled:Boolean($("admin-maintenance-enabled")?.checked),
   maintenanceMessage:$("admin-maintenance-msg")?.value||"",
   enableCloudUploads:Boolean($("admin-enable-cloud")?.checked),
   enableAiAgents:Boolean($("admin-enable-ai")?.checked),
   enableOnlineCatalog:Boolean($("admin-enable-online")?.checked),
   supportPhone:$("admin-support-phone")?.value||"",
   supportEmail:$("admin-support-email")?.value||"",
   subscriptionEnabled:Boolean($("admin-sub-enabled")?.checked),
   subscriptionTrialDays:Math.max(1,Math.min(30,Number($("admin-sub-trial-days")?.value)||7)),
   subscriptionWeeklyPrice:Math.max(1,Math.min(50000,Number($("admin-sub-price")?.value)||200)),
   subscriptionBkashNumber:$("admin-sub-bkash")?.value||"",
   subscriptionBkashType:$("admin-sub-bkash-type")?.value||"Personal",
   subscriptionNagadNumber:$("admin-sub-nagad")?.value||"",
   subscriptionNagadType:$("admin-sub-nagad-type")?.value||"Personal"
  };
  const data=await adminApi("settings",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
  if(data.settings){
   siteConfigState={...siteConfigState,...data.settings};
   applySiteBanner();
  }
  if(statusEl)statusEl.textContent=t("adminSettingsSaved");
  const overview=await adminApi("overview");
  renderAdminOverview(overview);
  await loadSubscriptionStatus();
 }catch(err){
  if(statusEl)statusEl.textContent=err.message;
  if(err.status===403){adminSessionToken="";loadAdminPanel()}
 }
});
$("admin-passcode-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 const statusEl=$("admin-passcode-status"),newPasscode=$("admin-new-passcode")?.value||"";
 if(statusEl)statusEl.textContent="";
 if(newPasscode.length<6){if(statusEl)statusEl.textContent=t("adminPassTooShort");return}
 try{
  await adminApi("change-passcode",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({newPasscode})});
  e.target.reset();
  if(statusEl)statusEl.textContent=t("adminPassUpdated");
  const overview=await adminApi("overview");
  renderAdminOverview(overview);
 }catch(err){
  if(statusEl)statusEl.textContent=err.message;
 }
});
function triggerBlobDownload(blob,filename){
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");
 a.href=url;
 a.download=filename;
 a.style.display="none";
 document.body.appendChild(a);
 a.click();
 a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function downloadProjectZip(triggerBtn){
 const zipBtns=[$("admin-head-zip-btn"),$("admin-export-zip-btn")].filter(Boolean);
 zipBtns.forEach(b=>{b.disabled=true});
 const statusEl=$("admin-passcode-status");
 if(statusEl)statusEl.textContent="";
 try{
  const headers={};
  if(adminSessionToken)headers["x-admin-token"]=adminSessionToken;
  if(currentUser&&typeof currentUser.getIdToken==="function"){
   try{headers.authorization="Bearer "+await currentUser.getIdToken()}catch{}
  }
  const res=await fetch("/api/admin/export-zip",{headers});
  if(!res.ok){
   const err=await res.json().catch(()=>({}));
   const error=new Error(err.error||"ZIP download failed");
   error.status=res.status;
   throw error;
  }
  const blob=await res.blob();
  triggerBlobDownload(blob,"sera-business-hub-complete.zip");
 }catch(err){
  if(statusEl)statusEl.textContent=err.message;
  if(err.status===403){adminSessionToken="";loadAdminPanel()}
 }finally{
  zipBtns.forEach(b=>{b.disabled=false});
  if(triggerBtn)triggerBtn.disabled=false;
 }
}
$("admin-head-zip-btn")?.addEventListener("click",e=>downloadProjectZip(e.currentTarget));
$("admin-export-zip-btn")?.addEventListener("click",e=>downloadProjectZip(e.currentTarget));
$("admin-export-backup-btn")?.addEventListener("click",()=>{
 const backup={
  exportedAt:new Date().toISOString(),
  businessName:$("business-name")?.value||"",
  shopPaymentSettings,
  siteConfigState,
  products:productsData,
  sales:salesData,
  modules:moduleData
 };
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
 triggerBlobDownload(blob,`sera_business_backup_${new Date().toISOString().slice(0,10)}.json`);
});
document.addEventListener("click",async e=>{
 const fileBtn=e.target.closest(".admin-del-file-btn");
 if(fileBtn){
  const fileId=fileBtn.dataset.fileId;
  if(!fileId||!(await showConfirmDialog(t("adminDeleteFileConfirm"),{danger:true})))return;
  try{
   await adminApi("cloud/files/"+encodeURIComponent(fileId),{method:"DELETE"});
   const overview=await adminApi("overview");
   renderAdminOverview(overview);
  }catch(err){alert(err.message)}
  return;
 }
 const shareBtn=e.target.closest(".admin-revoke-share-btn");
 if(shareBtn){
  const token=shareBtn.dataset.shareToken;
  if(!token||!(await showConfirmDialog(t("adminRevokeShareConfirm"),{danger:true})))return;
  try{
   await adminApi("cloud/shares/"+encodeURIComponent(token),{method:"DELETE"});
   const overview=await adminApi("overview");
   renderAdminOverview(overview);
  }catch(err){alert(err.message)}
  return;
 }
 const grantBtn=e.target.closest(".admin-sub-grant-btn");
 if(grantBtn){
  const uid=grantBtn.dataset.uid;
  if(!uid)return;
  try{
   await adminApi("subscription/grant",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({uid,days:7})});
   showToast(t("subGrantDone"),"success",2600);
   const overview=await adminApi("overview");
   renderAdminOverview(overview);
   loadSubscriptionStatus();
  }catch(err){alert(err.message)}
  return;
 }
 const revokeSubBtn=e.target.closest(".admin-sub-revoke-btn");
 if(revokeSubBtn){
  const paymentId=revokeSubBtn.dataset.paymentId;
  if(!paymentId||!(await showConfirmDialog(t("subRevokeConfirm"),{danger:true})))return;
  try{
   await adminApi("subscription/revoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({paymentId})});
   showToast(t("subRevokedDone"),"success",2600);
   const overview=await adminApi("overview");
   renderAdminOverview(overview);
   loadSubscriptionStatus();
  }catch(err){alert(err.message)}
 }
});

// Subscription & bKash/Nagad Weekly Auto-Activation System

async function subAuthHeaders(extra={}){
 const headers={"x-requested-with":"fetch",...extra};
 if(adminSessionToken)headers["x-admin-token"]=adminSessionToken;
 if(currentUser&&typeof currentUser.getIdToken==="function"){
  try{headers.authorization="Bearer "+await currentUser.getIdToken()}catch{}
 }else if(workspaceSessionToken){
  headers.authorization="Bearer "+workspaceSessionToken;
 }
 return headers;
}

function subFormatDate(ts){
 if(!ts)return"-";
 try{
  return new Date(ts).toLocaleDateString(language==="en"?"en-GB":"bn-BD",{day:"numeric",month:"short",year:"numeric"});
 }catch{return"-"}
}

function subStatusHeadline(){
 const s=subscriptionState,p=s.plan||{trialDays:7,weeklyPrice:200};
 if(s.state==="admin")return t("subStatusAdmin");
 if(s.state==="free")return t("subStatusFree");
 if(s.state==="paid")return t("subStatusPaid").replace("{days}",String(s.daysLeft||1)).replace("{date}",subFormatDate(s.paidUntil));
 if(s.state==="trial")return t("subStatusTrial").replace("{days}",String(s.daysLeft||1)).replace("{date}",subFormatDate(s.trialEndsAt));
 if(s.state==="expired")return t("subStatusExpired").replace("{price}",String(p.weeklyPrice||200));
 return t("subStatusGuest").replace("{trialDays}",String(p.trialDays||7)).replace("{price}",String(p.weeklyPrice||200));
}

function renderSubReceiverBox(){
 const labelEl=$("sub-receiver-label"),copyBtn=$("sub-copy-receiver-btn");
 if(!labelEl)return;
 const p=subscriptionState.plan||{};
 const isNagad=selectedSubMethod==="nagad";
 const num=isNagad?(p.nagadNumber||""):(p.bkashNumber||"");
 const type=isNagad?(p.nagadType||"Personal"):(p.bkashType||"Personal");
 const methodLabel=isNagad?"Nagad":"bKash";
 if(num){
  labelEl.textContent=`${t("subReceiverPrefix").replace("{method}",methodLabel).replace("{type}",type)} ${num}`;
  if(copyBtn){
   copyBtn.hidden=false;
   copyBtn.dataset.copyNumber=num;
  }
 }else{
  labelEl.textContent=t("subReceiverMissing").replace("{method}",methodLabel);
  if(copyBtn){
   copyBtn.hidden=true;
   copyBtn.dataset.copyNumber="";
  }
 }
}

function renderSubHistory(){
 const wrap=$("sub-history-wrap"),list=$("sub-history-list");
 if(!wrap||!list)return;
 const payments=Array.isArray(subscriptionState.payments)?subscriptionState.payments:[];
 if(!payments.length){
  wrap.hidden=true;
  list.replaceChildren();
  return;
 }
 wrap.hidden=false;
 list.replaceChildren();
 payments.forEach(p=>{
  const row=document.createElement("div");
  row.className="sub-history-row";
  const left=document.createElement("div");
  const title=document.createElement("strong");
  title.textContent=`${String(p.method||"").toUpperCase()} · ৳${p.amount||0} (${p.weeks||1}w)`;
  const meta=document.createElement("div");
  meta.className="hint";
  meta.style.margin="2px 0 0";
  meta.textContent=`${p.trxId||""} · ${p.senderPhone||""} · ${subFormatDate(p.createdAt)}`;
  left.append(title,meta);
  const badge=document.createElement("span");
  badge.className=`agent-tx-type-badge ${p.status==="revoked"?"is-cashout":"is-cashin"}`;
  badge.textContent=p.status==="revoked"?t("subBadgeRevoked"):t("subBadgePaid");
  row.append(left,badge);
  list.appendChild(row);
 });
}

function renderSubscriptionUi(){
 const pill=$("sub-status-pill"),pillText=$("sub-status-pill-text");
 const s=subscriptionState,p=s.plan||{trialDays:7,weeklyPrice:200};
 if(pill&&pillText){
  pill.hidden=false;
  pill.classList.remove("is-paid","is-expired");
  if(s.state==="admin"){
   pillText.textContent=t("subPillAdmin");
   pill.classList.add("is-paid");
  }else if(s.state==="free"){
   pillText.textContent=t("subPillFree");
   pill.classList.add("is-paid");
  }else if(s.state==="paid"){
   pillText.textContent=t("subPillPaid").replace("{days}",String(s.daysLeft||1));
   pill.classList.add("is-paid");
  }else if(s.state==="trial"){
   pillText.textContent=t("subPillTrial").replace("{days}",String(s.daysLeft||1));
  }else if(s.state==="expired"){
   pillText.textContent=t("subPillExpired");
   pill.classList.add("is-expired");
  }else{
   pillText.textContent=t("subPillGuest");
  }
 }

 const weeksSel=$("sub-weeks-select");
 if(weeksSel){
  const price=Number(p.weeklyPrice)||200;
  const curVal=weeksSel.value||"1";
  weeksSel.replaceChildren();
  [1,2,4].forEach(w=>{
   const opt=document.createElement("option");
   opt.value=String(w);
   opt.textContent=t("subWeekOption")
    .replace("{weeks}",String(w))
    .replace("{days}",String(w*7))
    .replace("{amount}",String(w*price));
   weeksSel.appendChild(opt);
  });
  if(["1","2","4"].includes(curVal))weeksSel.value=curVal;
 }

 const statusEl=$("sub-modal-status-text");
 if(statusEl)statusEl.textContent=subStatusHeadline();
 const closeBtn=$("sub-modal-close");
 if(closeBtn)closeBtn.hidden=Boolean(s.locked);
 const lockedActions=$("sub-locked-actions");
 if(lockedActions)lockedActions.hidden=!s.locked;

 renderSubReceiverBox();
 renderSubHistory();
}

function selectSubMethod(method){
 selectedSubMethod=method==="nagad"?"nagad":"bkash";
 $("sub-method-bkash")?.classList.toggle("active",selectedSubMethod==="bkash");
 $("sub-method-nagad")?.classList.toggle("active",selectedSubMethod==="nagad");
 renderSubReceiverBox();
}

function openSubPayModal(forceLock=false){
 const m=$("sub-pay-modal");
 if(!m)return;
 const errEl=$("sub-pay-error");
 if(errEl&&!forceLock){errEl.hidden=true;errEl.textContent=""}
 renderSubscriptionUi();
 m.style.display="flex";
}

function closeSubPayModal(){
 if(subscriptionState.locked)return;
 const m=$("sub-pay-modal");
 if(m)m.style.display="none";
}

function applySubscriptionState(sub,openModalIfLocked=false){
 if(!sub||typeof sub!=="object")return;
 subscriptionState=sub;
 renderSubscriptionUi();
 const onAdminPage=$("page-admin")?.classList.contains("active");
 if(subscriptionState.locked&&currentUser){
  if(!onAdminPage&&(openModalIfLocked||$("sub-pay-modal")?.style.display==="flex")){
   openSubPayModal(true);
  }
 }else if(!subscriptionState.locked&&openModalIfLocked===false){
  closeSubPayModal();
 }
}

async function loadSubscriptionStatus(){
 try{
  const res=await fetch("/api/subscription/status",{headers:await subAuthHeaders()});
  const data=await res.json().catch(()=>null);
  if(res.ok&&data&&data.subscription){
   applySubscriptionState(data.subscription,Boolean(currentUser&&data.subscription.locked));
  }
 }catch{}
}

function renderAdminSubscriptions(sub){
 const now=Date.now();
 if($("admin-sub-revenue"))$("admin-sub-revenue").textContent="৳"+(sub.totalRevenue||0);
 if($("admin-sub-paid"))$("admin-sub-paid").textContent=String(sub.activePaidCount||0);
 if($("admin-sub-trial"))$("admin-sub-trial").textContent=String(sub.activeTrialCount||0);
 if($("admin-sub-expired"))$("admin-sub-expired").textContent=String(sub.expiredCount||0);

 const payEl=$("admin-sub-payments-list");
 if(payEl){
  const payments=Array.isArray(sub.payments)?sub.payments:[];
  payEl.innerHTML=payments.length
   ?`<table class="data-table"><thead><tr><th>${t("date")}</th><th>${t("subColUser")}</th><th>${t("subColMethod")}</th><th>${t("subColPhone")}</th><th>TrxID</th><th>${t("subColAmount")}</th><th>${t("subColStatus")}</th><th>${t("adminActionCol")}</th></tr></thead><tbody>${payments.map(p=>{
    const isRevoked=p.status==="revoked";
    const actionBtn=isRevoked?"-":`<button type="button" class="small-btn danger admin-sub-revoke-btn" data-payment-id="${escapeHtml(p.id)}">${escapeHtml(t("subRevokeBtn"))}</button>`;
    return `<tr><td>${formatDate(p.createdAt)}</td><td>${escapeHtml(p.name||p.email||p.uid)}</td><td>${escapeHtml(String(p.method||"").toUpperCase())}</td><td>${escapeHtml(p.senderPhone||"")}</td><td><code>${escapeHtml(p.trxId||"")}</code></td><td>৳${Number(p.amount)||0} (${Number(p.weeks)||1}w)</td><td>${escapeHtml(isRevoked?t("subBadgeRevoked"):t("subBadgePaid"))}</td><td>${actionBtn}</td></tr>`;
   }).join("")}</tbody></table>`
   :`<p class="center">${t("noTransactions")}</p>`;
 }

 const accEl=$("admin-sub-accounts-list");
 if(accEl){
  const accounts=Array.isArray(sub.accounts)?sub.accounts:[];
  accEl.innerHTML=accounts.length
   ?`<table class="data-table"><thead><tr><th>${t("subColUser")}</th><th>${t("subColStatus")}</th><th>${t("subColExpires")}</th><th>${t("adminActionCol")}</th></tr></thead><tbody>${accounts.map(a=>{
    const paidUntil=Number(a.paidUntil)||0,trialEndsAt=Number(a.trialEndsAt)||0;
    const isPaid=paidUntil>now,isTrial=!isPaid&&trialEndsAt>now;
    const badge=isPaid?t("subBadgePaid"):isTrial?t("subBadgeTrial"):t("subBadgeExpired");
    const expires=Math.max(paidUntil,trialEndsAt);
    return `<tr><td>${escapeHtml(a.name||a.email||a.uid)}</td><td>${escapeHtml(badge)}</td><td>${formatDate(expires)}</td><td><button type="button" class="small-btn success admin-sub-grant-btn" data-uid="${escapeHtml(a.uid)}">${escapeHtml(t("subGrantBtn"))}</button></td></tr>`;
   }).join("")}</tbody></table>`
   :`<p class="center">${t("noRecords")}</p>`;
 }
}

$("sub-status-pill")?.addEventListener("click",()=>openSubPayModal(false));
$("sub-modal-close")?.addEventListener("click",closeSubPayModal);
$("sub-pay-modal")?.addEventListener("click",e=>{if(e.target===$("sub-pay-modal")&&!subscriptionState.locked)closeSubPayModal()});
$("sub-method-bkash")?.addEventListener("click",()=>selectSubMethod("bkash"));
$("sub-method-nagad")?.addEventListener("click",()=>selectSubMethod("nagad"));
$("sub-copy-receiver-btn")?.addEventListener("click",async e=>{
 const num=e.currentTarget?.dataset?.copyNumber;
 if(!num)return;
 try{
  await navigator.clipboard.writeText(num);
  showToast(`${t("subCopied")}: ${num}`,"success",2400);
 }catch{
  showToast(num,"info",2600);
 }
});
$("sub-switch-account-btn")?.addEventListener("click",()=>{
 subscriptionState.locked=false;
 closeSubPayModal();
 logoutBtn?.click();
});
$("sub-open-admin-btn")?.addEventListener("click",()=>{
 const m=$("sub-pay-modal");
 if(m)m.style.display="none";
 showPage("admin");
});
$("sub-pay-form")?.addEventListener("submit",async e=>{
 e.preventDefault();
 const errEl=$("sub-pay-error");
 if(errEl){errEl.hidden=true;errEl.textContent=""}
 if(!currentUser){
  showToast(t("loginRequired"),"warning");
  closeSubPayModal();
  openAuthModal("login");
  return;
 }
 const weeks=Math.max(1,Number($("sub-weeks-select")?.value)||1);
 const price=Number(subscriptionState.plan?.weeklyPrice)||200;
 const amount=weeks*price;
 const senderPhone=$("sub-sender-phone")?.value?.trim()||"";
 const trxId=$("sub-trx-id")?.value?.trim()||"";
 const btn=$("sub-pay-submit");
 if(btn)btn.disabled=true;
 try{
  const res=await fetch("/api/subscription/pay",{
   method:"POST",
   headers:await subAuthHeaders({"content-type":"application/json"}),
   body:JSON.stringify({method:selectedSubMethod,senderPhone,trxId,amount})
  });
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||"Payment verification failed");
  if($("sub-trx-id"))$("sub-trx-id").value="";
  if(data.subscription){
   applySubscriptionState(data.subscription,false);
  }
  closeSubPayModal();
  showToast(t("subPaySuccess"),"success",4500);
  loadUserData();
  loadAllModules();
  if($("page-cloud")?.classList.contains("active"))loadCloudStorage();
  if($("page-admin")?.classList.contains("active"))loadAdminPanel();
 }catch(err){
  if(errEl){errEl.hidden=false;errEl.textContent=err.message}
 }finally{
  if(btn)btn.disabled=false;
 }
});

loadPublicSiteConfig();
loadSubscriptionStatus();
initFirebaseSdk();
