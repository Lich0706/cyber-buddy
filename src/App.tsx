import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./App.css";

interface PerceptionPayload {
  content: string;
  error_type: string;
}

function App() {
  const [catState, setCatState] = useState<"idle" | "thinking" | "coding">("idle");
  const [bubbleText, setBubbleText] = useState<string>("喵呜~ 元气小猫已上线！今天也一起加油吧 (≧∇≦)ﾉ");
  const [inputText, setInputText] = useState<string>("");
  const [detectedError, setDetectedError] = useState<string | null>(null);
  const dragStartPos = useRef<{ x: number; y: number } | null>(null);
  const typeIntervalRef = useRef<number | null>(null);

  // 打字机流式动效函数
  const playTypewriter = (fullText: string) => {
    if (typeIntervalRef.current) clearInterval(typeIntervalRef.current);
    let index = 0;
    setBubbleText("");

    typeIntervalRef.current = window.setInterval(() => {
      index++;
      setBubbleText(fullText.slice(0, index));
      if (index >= fullText.length) {
        if (typeIntervalRef.current) clearInterval(typeIntervalRef.current);
      }
    }, 28);
  };

  useEffect(() => {
    const unlisten = listen<PerceptionPayload>("error_detected", (event) => {
      const { content, error_type } = event.payload;
      setDetectedError(content);
      setCatState("coding");
      playTypewriter(`喵！检测到代码出现「${error_type}」报错，需要我帮你分析吗？`);
    });

    return () => {
      unlisten.then((fn) => fn());
      if (typeIntervalRef.current) clearInterval(typeIntervalRef.current);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) {
      dragStartPos.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (dragStartPos.current) {
      const dx = Math.abs(e.clientX - dragStartPos.current.x);
      const dy = Math.abs(e.clientY - dragStartPos.current.y);
      if (dx > 2 || dy > 2) {
        dragStartPos.current = null;
        invoke("start_drag").catch(console.error);
      }
    }
  };

  const handleMouseUp = () => {
    if (dragStartPos.current) {
      dragStartPos.current = null;
      if (catState === "thinking") return;

      if (detectedError) {
        handleAnalyzeError();
        return;
      }

      const idleQuotes = [
        "喵呜~ 主人累了吗？要记得喝口水休息一下哦 (っ'ω')っ",
        "蹭蹭主人的手腕~ 今天的主人也在闪闪发光呢！",
        "小猫把耳朵竖起来啦！所有 Bug 都别想靠近主人！",
        "呼噜呼噜... 只要在主人身边，小猫电量就永远 100% 喵！",
        "主人加油呀！(๑•̀ㅂ•́)و✧ 小猫一直陪着你呢！"
      ];
      playTypewriter(idleQuotes[Math.floor(Math.random() * idleQuotes.length)]);
      setCatState("idle");
    }
  };

  const handleAnalyzeError = async () => {
    if (!detectedError || catState === "thinking") return;

    const errorToAnalyze = detectedError;
    setDetectedError(null);
    setCatState("thinking");
    setBubbleText("正在解析报错堆栈喵...");

    try {
      const prompt = `请帮我简要分析以下代码报错的原因和修复建议：\n${errorToAnalyze.slice(0, 300)}`;
      const reply = await invoke<string>("ask_llm", { prompt });
      playTypewriter(reply);
    } catch (err) {
      console.error(err);
      setBubbleText("呜... 分析报错时发生异常喵！");
    } finally {
      setCatState("idle");
    }
  };

  const handleSendMessage = async () => {
    const query = inputText.trim();
    if (!query || catState === "thinking") return;

    setInputText("");
    setDetectedError(null);
    setCatState("thinking");
    setBubbleText("正在连接量子大脑思考中...");

    try {
      const reply = await invoke<string>("ask_llm", { prompt: query });
      playTypewriter(reply);
    } catch (err) {
      console.error(err);
      setBubbleText("呜... 大脑链路断开了，检查下配置喵！");
    } finally {
      setCatState("idle");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleSendMessage();
    }
  };

  return (
    <div className="container">
      <div className="hud-bubble">
        {bubbleText}
        {detectedError && (
          <div className="quick-action-btn" onClick={handleAnalyzeError}>
            [ 点我快速诊断 ]
          </div>
        )}
      </div>

      <div
        className="cyber-cat-body"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
      >
        <div className="cat-face-led">
          {catState === "idle" && "=(^·ω·^)="}
          {catState === "thinking" && "=(⚡ω⚡)="}
          {catState === "coding" && "=(😾ω😾)="}
        </div>
      </div>

      <div
        className="input-bar-container"
        onMouseDown={(e) => e.stopPropagation()}
        onMouseMove={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type="text"
          className="cyber-input"
          placeholder="问问赛博小猫..."
          value={inputText}
          disabled={catState === "thinking"}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
        />
      </div>
    </div>
  );
}

export default App;