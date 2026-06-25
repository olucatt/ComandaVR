import { useState, useEffect, useCallback } from "react";
import { Settings2, Plus, Trash2, Receipt, X, Save, Sun, Moon } from "lucide-react";

const fmtBRL = (n) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(n) ? n : 0);
const fmtDateShort = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const fmtWeekday = (d) => d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
const toLocalISODate = (d) => { const y = d.getFullYear(); const m = String(d.getMonth() + 1).padStart(2, "0"); const day = String(d.getDate()).padStart(2, "0"); return `${y}-${m}-${day}`; };
const startOfDay = (d) => { const c = new Date(d); c.setHours(0, 0, 0, 0); return c; };
const isWeekday = (d) => { const day = d.getDay(); return day !== 0 && day !== 6; };
const addDays = (d, n) => { const c = new Date(d); c.setDate(c.getDate() + n); return c; };
const countDaysBetween = (start, endExclusive, businessOnly) => { let count = 0; let cur = new Date(start); while (cur < endExclusive) { if (!businessOnly || isWeekday(cur)) count++; cur = addDays(cur, 1); } return count; };

function computeCycle(creditDay, today) {
  const y = today.getFullYear(); const m = today.getMonth(); const safeCreditDay = Math.min(creditDay, 28);
  let creditThisMonth = startOfDay(new Date(y, m, safeCreditDay));
  if (today >= creditThisMonth) return { cycleStart: creditThisMonth, cycleEnd: startOfDay(new Date(y, m + 1, safeCreditDay)) };
  return { cycleStart: startOfDay(new Date(y, m - 1, safeCreditDay)), cycleEnd: creditThisMonth };
}

const DEFAULT_CONFIG = { monthlyValue: 850, creditDay: 1, businessDaysOnly: false };

export default function App() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [expenses, setExpenses] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftConfig, setDraftConfig] = useState(DEFAULT_CONFIG);
  const [saveNote, setSaveNote] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [dateInput, setDateInput] = useState(toLocalISODate(new Date()));
  const [noteInput, setNoteInput] = useState("");
  const [formError, setFormError] = useState("");
  const [flashIndices, setFlashIndices] = useState(new Set());
  const [darkMode, setDarkMode] = useState(false);
  const TOTAL_BILLS = 20;

  useEffect(() => {
    let loadedConfig = DEFAULT_CONFIG; let loadedExpenses = [];
    try { const c = localStorage.getItem("vr-config"); if (c) loadedConfig = { ...DEFAULT_CONFIG, ...JSON.parse(c) }; } catch (e) {}
    try { const e = localStorage.getItem("vr-expenses"); if (e) loadedExpenses = JSON.parse(e); } catch (e) {}
    
    // Checar preferência de tema escura salva ou do sistema
    const savedTheme = localStorage.getItem("vr-theme");
    if (savedTheme === "dark" || (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
      setDarkMode(true);
    }

    setConfig(loadedConfig); setDraftConfig(loadedConfig); setExpenses(loadedExpenses); setLoading(false);
  }, []);

  const toggleTheme = () => {
    const nextTheme = !darkMode;
    setDarkMode(nextTheme);
    localStorage.setItem("vr-theme", nextTheme ? "dark" : "light");
  };

  const persistExpenses = useCallback((next) => {
    setExpenses(next);
    try { localStorage.setItem("vr-expenses", JSON.stringify(next)); } catch (e) {}
  }, []);

  const saveSettings = () => {
    const monthlyValue = Math.max(0, Number(draftConfig.monthlyValue) || 0);
    const creditDay = Math.min(28, Math.max(1, Number(draftConfig.creditDay) || 1));
    const next = { ...draftConfig, monthlyValue, creditDay };
    setConfig(next); setDraftConfig(next);
    try { localStorage.setItem("vr-config", JSON.stringify(next)); setSaveNote("Salvo."); setTimeout(() => setSaveNote(""), 1500); } catch (e) {}
  };

  const today = startOfDay(new Date());
  const { cycleStart, cycleEnd } = computeCycle(config.creditDay, today);
  const elapsedEnd = addDays(today, 1) < cycleEnd ? addDays(today, 1) : cycleEnd;
  const totalUnits = Math.max(1, countDaysBetween(cycleStart, cycleEnd, config.businessDaysOnly));
  const elapsedUnits = countDaysBetween(cycleStart, elapsedEnd, config.businessDaysOnly);
  const dailyRate = config.monthlyValue / totalUnits;
  const accumulated = elapsedUnits * dailyRate;

  const cycleExpenses = expenses.filter((e) => {
    const d = startOfDay(new Date(e.date + "T00:00:00"));
    return d >= cycleStart && d < cycleEnd;
  }).sort((a, b) => (a.date < b.date ? 1 : -1));

  const totalSpent = cycleExpenses.reduce((s, e) => s + e.amount, 0);
  const saldo = accumulated - totalSpent;
  const daysLeftInclToday = Math.max(1, totalUnits - elapsedUnits + 1);
  const suggestedPerDay = (config.monthlyValue - totalSpent) / daysLeftInclToday;
  const pctSpent = config.monthlyValue > 0 ? totalSpent / config.monthlyValue : 0;
  const billsRemaining = (spent) => Math.max(0, Math.min(TOTAL_BILLS, Math.round(TOTAL_BILLS * (1 - (config.monthlyValue > 0 ? spent / config.monthlyValue : 0)))));
  const currentBillsRemaining = billsRemaining(totalSpent);

  const addExpense = (e) => {
    e.preventDefault();
    const amount = Number(amountInput.replace(",", "."));
    if (!amount || amount <= 0) return setFormError("Informe um valor maior que zero.");
    if (!dateInput) return setFormError("Informe uma data.");
    setFormError("");
    const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, amount, date: dateInput, note: noteInput.trim() };
    const entryDate = startOfDay(new Date(dateInput + "T00:00:00"));
    
    if (entryDate >= cycleStart && entryDate < cycleEnd) {
      const before = currentBillsRemaining; const after = billsRemaining(totalSpent + amount);
      if (after < before) {
        const lost = []; for (let i = after; i < before; i++) lost.push(i);
        setFlashIndices(new Set(lost)); setTimeout(() => setFlashIndices(new Set()), 900);
      }
    }
    persistExpenses([...expenses, entry]); setAmountInput(""); setNoteInput("");
  };

  const removeExpense = (id) => persistExpenses(expenses.filter((e) => e.id !== id));

  if (loading) return <div className={`min-h-screen flex items-center justify-center ${darkMode ? "bg-stone-900 text-stone-400" : "bg-[#F1ECDD] text-[#8A8175]"}`}><p className="text-sm font-mono">Carregando...</p></div>;

  return (
    <div className={`min-h-screen w-full pb-24 transition-colors duration-200 ${darkMode ? "bg-stone-900 text-stone-100" : "bg-[#F1ECDD] text-[#2C2620]"}`}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
        .font-display { font-family: 'Space Grotesk', system-ui, sans-serif; }
        .font-mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; }
        .dotted-leader { flex: 1; border-bottom: 1px dotted ${darkMode ? "#44403c" : "#D8CFB8"}; margin: 0 6px; transform: translateY(-3px); }
        .torn-edge { background-image: radial-gradient(circle at 6px 6px, ${darkMode ? "#1c1917" : "#F1ECDD"} 6px, transparent 6px); background-size: 12px 12px; background-position: bottom; height: 6px; }
        input:focus, button:focus { outline: 2px solid #C97A1A; outline-offset: 1px; }
        @keyframes billLoss { 0% { transform: scale(1) rotate(0deg); opacity: 1; background-color: #B23A2E; } 40% { transform: scale(1.15) rotate(-4deg); opacity: 1; background-color: #B23A2E; } 100% { transform: scale(0.9) rotate(0deg); opacity: 0.25; } }
        .bill-flash { animation: billLoss 0.85s ease-out forwards; }
      `}</style>
      
      <div className="max-w-md mx-auto px-4 py-6">
        <div className="flex items-start justify-between mb-5">
          <div>
            <h1 className="font-display font-bold text-2xl tracking-tight">Comanda VR</h1>
            <p className={`font-mono text-xs ${darkMode ? "text-stone-400" : "text-[#8A8175]"}`}>controle diário</p>
          </div>
          <button onClick={() => setSettingsOpen((s) => !s)} className={`p-2 rounded-full border ${darkMode ? "bg-stone-800 border-stone-700" : "bg-[#FFFDF6] border-[#D8CFB8]"}`}><Settings2 size={18} /></button>
        </div>
        
        {settingsOpen && (
          <div className={`mb-5 p-4 rounded-md border ${darkMode ? "bg-stone-800 border-stone-700" : "bg-[#FFFDF6] border-[#D8CFB8]"}`}>
            <div className="flex items-center justify-between mb-3"><h2 className="font-display font-bold text-sm">Configurações</h2><button onClick={() => setSettingsOpen(false)}><X size={16} /></button></div>
            <label className={`block text-xs font-mono mb-1 ${darkMode ? "text-stone-400" : "text-[#8A8175]"}`}>Valor mensal (R$)</label>
            <input type="number" value={draftConfig.monthlyValue} onChange={(ev) => setDraftConfig((c) => ({ ...c, monthlyValue: ev.target.value }))} className={`w-full mb-3 px-3 py-2 rounded font-mono text-sm border ${darkMode ? "bg-stone-900 border-stone-700 text-white" : "bg-white border-stone-300"}`} />
            <label className={`block text-xs font-mono mb-1 ${darkMode ? "text-stone-400" : "text-[#8A8175]"}`}>Dia do crédito</label>
            <input type="number" min="1" max="28" value={draftConfig.creditDay} onChange={(ev) => setDraftConfig((c) => ({ ...c, creditDay: ev.target.value }))} className={`w-full mb-3 px-3 py-2 rounded font-mono text-sm border ${darkMode ? "bg-stone-900 border-stone-700 text-white" : "bg-white border-stone-300"}`} />
            <label className="flex items-center gap-2 mb-4 text-sm"><input type="checkbox" checked={draftConfig.businessDaysOnly} onChange={(ev) => setDraftConfig((c) => ({ ...c, businessDaysOnly: ev.target.checked }))} /><span>Só dias úteis</span></label>
            <button onClick={saveSettings} className="w-full flex items-center justify-center gap-2 py-2 rounded font-display font-bold text-sm bg-[#C97A1A] text-white"><Save size={15} /> Salvar</button>
            {saveNote && <p className="text-xs text-center mt-2 text-[#2F6B4F]">{saveNote}</p>}
          </div>
        )}

        <div className={`rounded-md mb-5 overflow-hidden border ${darkMode ? "bg-stone-800 border-stone-700" : "bg-[#FFFDF6] border-[#D8CFB8]"}`}>
          <div className="px-5 pt-4 pb-3">
            <div className="flex justify-between items-baseline mb-1"><span className={`font-mono text-xs ${darkMode ? "text-stone-400" : "text-[#8A8175]"}`}>Ciclo atual</span><span className={`font-mono text-xs ${darkMode ? "text-stone-400" : "text-[#8A8175]"}`}>{fmtDateShort(cycleStart)} – {fmtDateShort(addDays(cycleEnd, -1))}</span></div>
            <div className="text-center my-4"><div className={`font-display font-bold text-4xl ${saldo < 0 ? "text-[#B23A2E]" : "text-[#2F6B4F]"}`}>{fmtBRL(saldo)}</div><div className={`font-mono text-xs mt-1 ${darkMode ? "text-stone-400" : "text-[#8A8175]"}`}>{saldo < 0 ? "negativo no ciclo" : "disponível hoje"}</div></div>
            <div className={`border-t pt-3 ${darkMode ? "border-stone-700" : "border-[#D8CFB8]"}`} style={{ borderStyle: "dashed" }}>
              <div className="flex items-baseline mb-1.5 font-mono text-sm"><span className={darkMode ? "text-stone-400" : "text-[#8A8175]"}>Acumulado até hoje</span><span className="dotted-leader" /><span>{fmtBRL(accumulated)}</span></div>
              <div className="flex items-baseline mb-1.5 font-mono text-sm"><span className={darkMode ? "text-stone-400" : "text-[#8A8175]"}>Gasto no ciclo</span><span className="dotted-leader" /><span>{fmtBRL(totalSpent)}</span></div>
              <div className="flex items-baseline font-mono text-sm"><span className={darkMode ? "text-stone-400" : "text-[#8A8175]"}>Valor diário base</span><span className="dotted-leader" /><span>{fmtBRL(dailyRate)}</span></div>
            </div>
            <p className={`font-mono text-xs italic mt-3 pt-2 border-t ${darkMode ? "border-stone-700 text-stone-400" : "border-[#D8CFB8] text-[#8A8175]"}`} style={{ borderStyle: "dashed" }}>{daysLeftInclToday} {config.businessDaysOnly ? "dia(s) útil(eis)" : "dia(s)"} restantes · ideal: <strong className={suggestedPerDay < 0 ? "text-[#B23A2E]" : ""}>{fmtBRL(suggestedPerDay)}</strong>/dia.</p>
          </div>
          <div className="torn-edge" />
        </div>

        <div className={`mb-5 p-4 rounded-md border ${darkMode ? "bg-stone-800 border-stone-700" : "bg-[#FFFDF6] border-[#D8CFB8]"}`}>
          <div className="flex items-baseline justify-between mb-2"><h2 className="font-display font-bold text-sm">Maço do mês</h2><span className={`font-mono text-xs ${pctSpent > 1 ? "text-[#B23A2E]" : darkMode ? "text-stone-400" : "text-[#8A8175]"}`}>{Math.round(pctSpent * 100)}% gasto</span></div>
          <div className="grid grid-cols-10 gap-1 mb-3">
            {Array.from({ length: TOTAL_BILLS }).map((_, i) => <div key={i} className={`h-5 rounded-sm flex items-center justify-center text-[10px] font-bold select-none ${flashIndices.has(i) ? "bill-flash" : ""}`} style={flashIndices.has(i) ? { color: "rgba(255,255,255,0.8)" } : i >= currentBillsRemaining ? { border: `1px dashed ${darkMode ? "#44403c" : "#D8CFB8"}`, opacity: 0.5, color: darkMode ? "#44403c" : "#D8CFB8" } : { backgroundColor: "#C97A1A", color: "rgba(255,255,255,0.5)" }}>$</div>)}
          </div>
          <div className={`h-2.5 rounded-full overflow-hidden mb-1.5 ${darkMode ? "bg-stone-700" : "bg-[#D8CFB8]"}`}><div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, pctSpent * 100)}%`, backgroundColor: pctSpent > 1 ? "#B23A2E" : pctSpent > 0.85 ? "#C97A1A" : "#2F6B4F" }} /></div>
        </div>

        <form onSubmit={addExpense} className={`mb-5 p-4 rounded-md border ${darkMode ? "bg-stone-800 border-stone-700" : "bg-[#FFFDF6] border-[#D8CFB8]"}`}>
          <h2 className="font-display font-bold text-sm mb-3">Lançar gasto</h2>
          <div className="flex gap-2 mb-2">
            <input type="number" step="0.01" placeholder="R$ 0,00" value={amountInput} onChange={(e) => setAmountInput(e.target.value)} className={`w-28 px-3 py-2 rounded font-mono text-sm border ${darkMode ? "bg-stone-900 border-stone-700 text-white" : "bg-white border-stone-300"}`} />
            <input type="date" value={dateInput} onChange={(e) => setDateInput(e.target.value)} className={`flex-1 px-3 py-2 rounded font-mono text-sm border ${darkMode ? "bg-stone-900 border-stone-700 text-white" : "bg-white border-stone-300"}`} />
          </div>
          <input type="text" placeholder="Nota (ex.: almoço)" value={noteInput} onChange={(e) => setNoteInput(e.target.value)} className={`w-full mb-3 px-3 py-2 rounded font-mono text-sm border ${darkMode ? "bg-stone-900 border-stone-700 text-white" : "bg-white border-stone-300"}`} />
          {formError && <p className="text-xs mb-2 text-[#B23A2E]">{formError}</p>}
          <button type="submit" className="w-full flex items-center justify-center gap-2 py-2 rounded font-display font-bold text-sm bg-[#C97A1A] text-white"><Plus size={16} /> Lançar</button>
        </form>

        <div className={`p-4 rounded-md border ${darkMode ? "bg-stone-800 border-stone-700" : "bg-[#FFFDF6] border-[#D8CFB8]"}`}>
          <div className="flex items-center justify-between mb-3"><h2 className="font-display font-bold text-sm flex items-center gap-1.5"><Receipt size={15} /> Histórico</h2></div>
          {cycleExpenses.length === 0 ? <p className={`font-mono text-xs italic ${darkMode ? "text-stone-500" : "text-[#8A8175]"}`}>Nenhum gasto.</p> : <ul className="space-y-2">{cycleExpenses.map((e) => { const d = new Date(e.date + "T00:00:00"); return <li key={e.id} className="flex items-baseline font-mono text-sm gap-2"><span className={darkMode ? "text-stone-400" : "text-[#8A8175]"} style={{ minWidth: "62px" }}>{fmtWeekday(d)} {fmtDateShort(d)}</span><span className="truncate">{e.note || "Gasto"}</span><span className="dotted-leader" /><span className="shrink-0">{fmtBRL(e.amount)}</span><button onClick={() => removeExpense(e.id)} className="ml-1 shrink-0 text-[#B23A2E]"><Trash2 size={14} /></button></li>; })}</ul>}
        </div>
      </div>

      {/* Botão de Alternar Modo Claro / Escuro */}
      <button 
        onClick={toggleTheme} 
        className={`fixed bottom-6 right-6 p-3 rounded-full shadow-lg border transition-transform active:scale-95 ${darkMode ? "bg-stone-800 border-stone-700 text-amber-400" : "bg-white border-[#D8CFB8] text-stone-700"}`}
        aria-label="Alternar tema"
      >
        {darkMode ? <Sun size={20} /> : <Moon size={20} />}
      </button>
    </div>
  );
}
