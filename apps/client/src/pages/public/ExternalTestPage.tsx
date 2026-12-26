import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock3, LoaderCircle, Send, ShieldCheck } from 'lucide-react';
import { getPublicTestAttempt, savePublicTestAnswer, submitPublicTestAttempt, type PublicTestAttempt } from '../../features/test-panel/api';
type Answer = string | string[];
type Answers = Record<string, Answer>;
const hasAnswer = (v: Answer | undefined) => Array.isArray(v) ? v.length > 0 : Boolean(v?.trim());
const timerText = (n: number) => `${String(Math.floor(Math.max(0,n)/60)).padStart(2,'0')}:${String(Math.max(0,n)%60).padStart(2,'0')}`;
export function ExternalTestPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [answers,setAnswers] = useState<Answers>({});
  const [index,setIndex] = useState(0);
  const [now,setNow] = useState(Date.now());
  const [submitError,setSubmitError] = useState('');
  const autoSubmit = useRef(false);
  const query = useQuery({ queryKey:['external-test-attempt',token], queryFn:()=>getPublicTestAttempt(token), enabled:Boolean(token), retry:false, refetchOnWindowFocus:true });
  const data = query.data;
  const questions = data?.test.questions ?? [];
  const current = questions[index];
  const seconds = data ? Math.max(0,Math.ceil((new Date(data.attempt.deadlineAt).getTime()-now)/1000)) : 0;
  const terminal = data?.attempt.status === 'submitted' || data?.attempt.status === 'expired';
  useEffect(()=>{ if(data){ const restored:Answers={}; data.attempt.answers.forEach(a=>{restored[a.questionId]=a.answer}); setAnswers(restored); } },[data?.attempt.id]);
  useEffect(()=>{ const id=window.setInterval(()=>setNow(Date.now()),1000); return ()=>window.clearInterval(id); },[]);
  const save = useMutation({ mutationFn:(v:{id:string;answer:Answer})=>savePublicTestAnswer(token,v.id,v.answer) });
  const submitMutation = useMutation({
    mutationFn:()=>submitPublicTestAttempt(token),
    onSuccess:(result)=>{ qc.setQueryData<PublicTestAttempt>(['external-test-attempt',token],result); setSubmitError(''); },
    onError:(e)=>setSubmitError(e instanceof Error?e.message:'Submission failed. Please try again.'),
  });
  const answered = useMemo(()=>questions.filter(q=>hasAnswer(answers[q.id])).length,[questions,answers]);
  const change=(id:string,value:Answer,immediate=false)=>{setAnswers(old=>({...old,[id]:value})); if(immediate) save.mutate({id,answer:value});};
  const doSubmit=async(automatic=false)=>{
    if(submitMutation.isPending || terminal) return;
    if(!automatic && !window.confirm('Submit your test now? You cannot change answers afterwards.')) return;
    setSubmitError('');
    try { for(const q of questions){ const a=answers[q.id]; if(a!==undefined) await savePublicTestAnswer(token,q.id,a); } await submitMutation.mutateAsync(); }
    catch(e){setSubmitError(e instanceof Error?e.message:'Could not save your answers. Please try again.');}
  };
  useEffect(()=>{ if(data?.attempt.status==='in_progress' && seconds===0 && !autoSubmit.current && !submitMutation.isPending){ autoSubmit.current=true; void doSubmit(true); } },[data?.attempt.status,seconds,submitMutation.isPending]);
  if(query.isLoading) return <main className="min-h-screen grid place-items-center bg-slate-50"><p className="text-slate-600"><LoaderCircle className="inline animate-spin mr-2"/>Loading test…</p></main>;
  if(query.isError || !data) return <main className="min-h-screen grid place-items-center bg-slate-50 p-5"><section className="max-w-lg rounded-2xl bg-white border p-7"><h1 className="font-bold text-rose-700"><AlertCircle className="inline mr-2"/>Test unavailable</h1><p className="mt-3 text-sm text-slate-600">{query.error instanceof Error?query.error.message:'Unable to load this test.'}</p><button className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-white" onClick={()=>navigate(`/test-invitation/${encodeURIComponent(token)}`)}>Back to invitation</button></section></main>;
  if(terminal) return <main className="min-h-screen grid place-items-center bg-slate-50 p-5"><section className="max-w-xl rounded-2xl bg-white border p-8 text-center"><div className="text-emerald-700"><CheckCircle2 size={38} className="mx-auto"/></div><h1 className="mt-4 text-2xl font-bold">{data.attempt.status==='submitted'?'Test submitted successfully':'Test time expired'}</h1><p className="mt-2 text-sm text-slate-600">{data.attempt.status==='submitted'?'Your answers have been submitted. You may close this page.':'The allotted time has ended and this attempt is closed.'}</p></section></main>;
  return <main className="min-h-screen bg-slate-50 pb-10">
    <header className="sticky top-0 z-10 border-b bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4"><div><p className="text-xs font-bold uppercase tracking-wider text-blue-600">Forge Loom · External Assessment</p><h1 className="font-bold text-slate-900">{data.test.title}</h1></div><div className={`flex items-center gap-2 rounded-lg px-3 py-2 font-mono font-bold ${seconds<=300?'bg-rose-50 text-rose-700':'bg-slate-100 text-slate-800'}`}><Clock3 size={17}/>{timerText(seconds)}</div></div></header>
    <div className="mx-auto grid max-w-7xl gap-5 px-4 py-6 lg:grid-cols-[1fr_270px]">
      <section><div className="mb-3 flex justify-between text-sm text-slate-600"><span>Question {index+1} of {questions.length}</span><span>{answered} answered</span></div><div className="mb-5 h-2 rounded-full bg-slate-200"><div className="h-2 rounded-full bg-blue-600" style={{width:`${questions.length?answered/questions.length*100:0}%`}}/></div>
      {current?<article className="rounded-2xl border bg-white p-5 sm:p-8"><div className="flex justify-between text-xs text-slate-500"><b className="text-blue-700">QUESTION {index+1}</b><span>{current.points} point(s)</span></div><h2 className="mt-4 whitespace-pre-wrap text-lg font-semibold leading-8">{current.prompt}</h2>
      {current.mediaUrls.map(url=><a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Question attachment" className="mt-4 max-h-72 rounded-lg object-contain"/></a>)}
      {current.type==='short_answer'?<textarea className="mt-6 w-full rounded-xl border p-4 text-sm focus:border-blue-500 focus:outline-none" rows={6} maxLength={10000} placeholder="Type your answer…" value={typeof answers[current.id]==='string'?answers[current.id] as string:''} onChange={e=>change(current.id,e.target.value)} onBlur={()=>{const a=answers[current.id];if(typeof a==='string')save.mutate({id:current.id,answer:a});}}/>:
      <div className="mt-6 space-y-3">{(current.options??[]).map((option,i)=>{const selected=current.type==='multiple_choice'?Array.isArray(answers[current.id])&&(answers[current.id] as string[]).includes(option):answers[current.id]===option;return <label key={i} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${selected?'border-blue-500 bg-blue-50':'border-slate-200'}`}><input type={current.type==='multiple_choice'?'checkbox':'radio'} name={current.id} checked={selected} onChange={()=>{if(current.type==='multiple_choice'){const prev=Array.isArray(answers[current.id])?answers[current.id] as string[]:[];change(current.id,selected?prev.filter(x=>x!==option):[...prev,option],true);}else change(current.id,option,true);}}/><span className="text-sm">{option}</span></label>;})}</div>}
      <div className="mt-8 flex justify-between border-t pt-5"><button disabled={index===0} onClick={()=>setIndex(i=>Math.max(0,i-1))} className="inline-flex items-center gap-1 rounded-lg border px-4 py-2 disabled:opacity-40"><ChevronLeft size={16}/>Previous</button><button onClick={()=>setIndex(i=>Math.min(questions.length-1,i+1))} disabled={index===questions.length-1} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-white disabled:opacity-40">Next<ChevronRight size={16}/></button></div></article>:<p className="rounded-xl bg-amber-50 p-5 text-amber-800">No questions are available.</p>}</section>
      <aside className="space-y-4"><section className="rounded-2xl border bg-white p-5"><h2 className="font-semibold">Question palette</h2><div className="mt-4 grid grid-cols-5 gap-2">{questions.map((q,i)=><button key={q.id} onClick={()=>setIndex(i)} className={`h-10 rounded-lg border text-sm font-semibold ${index===i?'bg-blue-600 text-white border-blue-600':hasAnswer(answers[q.id])?'bg-emerald-50 text-emerald-800 border-emerald-200':'bg-white text-slate-600'}`}>{i+1}</button>)}</div></section>
      <section className="rounded-2xl border bg-white p-5"><h2 className="flex items-center gap-2 font-semibold"><ShieldCheck size={18}/>Before submitting</h2><p className="mt-2 text-sm text-slate-600">{questions.length-answered} unanswered question(s). Your answers are saved as you work.</p>{save.isError&&<p className="mt-2 text-xs text-rose-700">An answer could not be saved. Retry before submitting.</p>}{submitError&&<p className="mt-2 text-xs text-rose-700">{submitError}</p>}<button onClick={()=>void doSubmit()} disabled={submitMutation.isPending||save.isPending||!questions.length} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{submitMutation.isPending?<><LoaderCircle className="animate-spin"/>Submitting…</>:<>Submit test<Send size={16}/></>}</button></section></aside>
    </div></main>;
}
