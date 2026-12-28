import { useEffect,useState } from 'react';
import { Link,useNavigate } from '@tanstack/react-router';
import { Command,Eye,EyeOff,ArrowRight,ShieldCheck,Sun,Moon,ArrowLeft,LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { signInStaff,activateStaff } from '@/lib/command.functions';
import { useWorkspace } from './workspace';
import signinBackground from '@/assets/signin-background.jpg.asset.json';
export function AuthPage({mode='login'}:{mode?:'login'|'activate'|'reset'}) {
 const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [confirm,setConfirm]=useState('');const [show,setShow]=useState(false);const [forgot,setForgot]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [message,setMessage]=useState('');const [mfa,setMfa]=useState(false);const [qr,setQr]=useState('');const [factorId,setFactorId]=useState('');const [code,setCode]=useState('');const [validLink,setValidLink]=useState(false);const {dark,toggleTheme}=useWorkspace();const navigate=useNavigate();
 useEffect(()=>{if(mode==='login')return;const hash=new URLSearchParams(window.location.hash.slice(1));const expected=mode==='reset'?'recovery':'invite';const hashType=hash.get('type');if(hash.get('error')){setError(mode==='activate'?'Expired invitation. Ask your administrator for a new invitation.':'Password reset link expired. Request a new link.');return;}void supabase.auth.getSession().then(({data})=>{if(data.session&&(!hashType||hashType===expected))setValidLink(true);else setError(mode==='activate'?'Expired invitation. Ask your administrator for a new invitation.':'Password reset link expired. Request a new link.');});},[mode]);
 const verify=async()=>{const {data:assurance}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();const {data:roleRows}=await supabase.from('command_user_roles').select('role');if(roleRows?.some(r=>r.role==='Super Admin')&&assurance?.currentLevel!=='aal2'){
 const {data:factors}=await supabase.auth.mfa.listFactors();const verified=factors?.totp.find(f=>f.status==='verified');if(verified){setFactorId(verified.id);setMfa(true);return;}
 for(const f of factors?.all.filter(f=>f.status==='unverified')??[])await supabase.auth.mfa.unenroll({factorId:f.id});
 const {data:enrolled,error:e}=await supabase.auth.mfa.enroll({factorType:'totp',friendlyName:'Command Centre'});if(e)throw e;if(enrolled){setQr(enrolled.totp.qr_code);setFactorId(enrolled.id);setMfa(true);}return;
 }await navigate({to:'/dashboard'});};
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');setMessage('');try{
 if(mfa){const {error:e}=await supabase.auth.mfa.challengeAndVerify({factorId,code});if(e)throw e;await navigate({to:'/dashboard'});return;}
 if(forgot){const {error:e}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:`${window.location.origin}/reset-password`});if(e)throw e;setMessage('If this email has an account, a reset link has been sent.');return;}
 if(mode!=='login'){if(!validLink)throw new Error('Expired invitation. Ask your administrator for a new invitation.');if(password!==confirm)throw new Error('Passwords do not match.');if(password.length<12)throw new Error('Use at least 12 characters.');const {error:e}=await supabase.auth.updateUser({password});if(e)throw e;if(mode==='activate')await activateStaff();await verify();return;}
 const session=await signInStaff({data:{email,password}});const {error:e}=await supabase.auth.setSession(session);if(e)throw e;await verify();
 }catch(e){setError(e instanceof Error?e.message:'Could not sign in. Please try again.');}finally{setBusy(false);}};
 const step=mfa?2:1;
 const firstTab=mode==='login'?'Sign in':'Set password';
 const heading=forgot?'Reset your password':mode==='activate'?'Activate your account':mode==='reset'?'Set a new password':'Welcome back';
 const intro=forgot?'Enter your work email to receive a password reset link.':mode==='login'?'Sign in with your work email and password.':mode==='activate'?'Confirm your invitation by setting a secure password.':'Choose a secure password for your account.';
 const notices=<>{error&&<div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs leading-5 text-destructive">{error}</div>}{message&&<div role="status" className="rounded-xl border border-success/30 p-3 text-xs leading-5 text-success">{message}</div>}</>;
 return <div className="auth-screen flex flex-col">
  <img className="auth-bg" src={signinBackground.url} alt="" aria-hidden="true" />
  <div className="auth-veil" aria-hidden="true" />
  <svg className="auth-wave" viewBox="0 0 1440 520" preserveAspectRatio="none" aria-hidden="true"><path d="M0 330C220 250 380 430 640 360S1080 150 1440 260V520H0Z" fill="currentColor" opacity=".10"/><path d="M0 400C260 320 420 480 700 420S1140 250 1440 330V520H0Z" fill="currentColor" opacity=".14"/><path d="M0 460C300 400 520 510 800 470S1200 370 1440 410V520H0Z" fill="currentColor" opacity=".18"/></svg>
  <header className="relative z-10 flex h-20 shrink-0 items-center justify-between px-5 sm:px-10"><Link to="/" className="flex min-w-0 items-center gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[image:var(--primary-grad)] text-primary-foreground"><Command size={22}/></span><span className="truncate text-sm font-bold">Sales360 AI</span></Link><Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">{dark?<Sun/>:<Moon/>}</Button></header>
  <main className="relative z-10 mx-auto grid w-full max-w-[1280px] flex-1 items-center gap-8 px-5 pb-10 sm:px-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,440px)] lg:gap-16">
   <section className="min-w-0 text-center lg:text-left"><p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Korapala Pvt Ltd</p><h1 className="auth-headline mt-4">Sales360 <span className="text-primary">AI</span></h1><p className="mt-4 font-display text-xl font-bold sm:text-2xl">AI Command Centre</p><p className="mx-auto mt-3 hidden max-w-md text-sm leading-6 text-muted-foreground sm:block lg:mx-0">One workspace for every enquiry, conversation and sale.</p></section>
   <section className="auth-card mx-auto w-full max-w-[440px] p-5 sm:p-7" aria-label="Staff sign in">
    <div className="auth-tabs" role="tablist" aria-label="Sign-in steps" data-step={step}><button type="button" role="tab" className="auth-tab" aria-selected={step===1} onClick={()=>{setMfa(false);setError('');}}>{firstTab}</button><button type="button" role="tab" className="auth-tab" aria-selected={step===2} disabled={step===1} title={step===1?`${firstTab} first`:undefined}>Authenticate</button></div>
    <div className="mt-6 overflow-hidden"><div className="auth-track" data-step={step}>
     <form onSubmit={submit} className="space-y-5" inert={step!==1} aria-label={firstTab}>
      <div><h2 className="text-2xl font-bold">{heading}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{intro}</p></div>
      {mode==='login'&&<label className="block text-xs">Work email<input className="form-input mt-2" type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={e=>setEmail(e.target.value)} required/></label>}
      {!forgot&&<><label className="block text-xs">{mode==='login'?'Password':'New password'}<div className="relative mt-2"><input className="form-input pr-12" type={show?'text':'password'} autoComplete={mode==='login'?'current-password':'new-password'} placeholder={mode==='login'?'Enter your password':'At least 12 characters'} value={password} onChange={e=>setPassword(e.target.value)} required minLength={mode==='login'?1:12}/><Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1 h-9" aria-label={show?'Hide password':'Show password'} onClick={()=>setShow(!show)}>{show?<EyeOff/>:<Eye/>}</Button></div></label>{mode!=='login'&&<label className="block text-xs">Confirm password<input className="form-input mt-2" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required minLength={12}/></label>}</>}
      {mode==='login'&&!forgot&&<div className="flex justify-end"><Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={()=>{setForgot(true);setError('');}}>Forgot password?</Button></div>}
      {step===1&&notices}
      <Button className="h-12 w-full" type="submit" disabled={busy||(mode!=='login'&&!validLink)}>{busy?'Please wait…':forgot?'Send reset link':mode==='login'?'Sign in':'Set password and continue'}<ArrowRight/></Button>
      {forgot&&<Button type="button" variant="link" className="mx-auto flex text-xs" onClick={()=>{setForgot(false);setMessage('');}}><ArrowLeft/>Back to sign in</Button>}
     </form>
     <form onSubmit={submit} className="space-y-5" inert={step!==2} aria-label="Authenticate">
      <div><div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-secondary text-primary"><LockKeyhole size={22}/></div><h2 className="text-2xl font-bold">Two-step verification</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{qr?'Scan this code with your authenticator app, then enter the 6-digit code.':'Enter the 6-digit code from your authenticator app.'}</p></div>
      {qr&&<div className="rounded-xl bg-secondary p-4"><img src={qr} alt="Scan to enroll your authenticator" className="mx-auto size-44"/></div>}
      <label className="block text-xs">Verification code<input className="form-input mt-2 text-center text-lg tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} minLength={6} maxLength={6} required/></label>
      {step===2&&notices}
      <Button className="h-12 w-full" type="submit" disabled={busy}>{busy?'Please wait…':'Verify and continue'}<ArrowRight/></Button>
     </form>
    </div></div>
    <div className="mt-6 border-t pt-5 text-center text-xs leading-6 text-muted-foreground"><span className="flex items-center justify-center gap-2"><ShieldCheck size={13}/>Invitation-only access</span><p className="mx-auto">Need an account? Contact your workspace administrator.</p><Button variant="link" className="mt-1 text-xs" asChild><Link to="/"><ArrowLeft/>Back to test workspace</Link></Button></div>
   </section>
  </main>
  <footer className="relative z-10 shrink-0 pb-6 text-center text-xs text-muted-foreground">© 2026 Korapala Pvt Ltd</footer>
 </div>;
}
