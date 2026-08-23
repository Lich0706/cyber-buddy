use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{Emitter, Manager, State};
use tauri_plugin_clipboard_manager::ClipboardExt;

#[derive(Serialize, Clone)]
struct PerceptionPayload {
    content: String,
    error_type: String,
}

#[derive(Serialize, Deserialize, Clone)]
struct ChatMessage {
    role: String,
    content: String,
}

struct ChatHistory(Arc<Mutex<Vec<ChatMessage>>>);

#[derive(Serialize)]
struct ChatRequest {
    model: String,
    messages: Vec<ChatMessage>,
    temperature: f32,
}

#[derive(Deserialize)]
struct ChatChoice {
    message: ChatMessageResponse,
}

#[derive(Deserialize)]
struct ChatMessageResponse {
    content: String,
}

#[derive(Deserialize)]
struct ChatResponse {
    choices: Vec<ChatChoice>,
}

#[tauri::command]
fn start_drag(app_handle: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app_handle.get_webview_window("main") {
        window.start_dragging().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn ask_llm(
    prompt: String,
    history_state: State<'_, ChatHistory>,
) -> Result<String, String> {
    let client = reqwest::Client::new();
    let api_key = std::env::var("DEEPSEEK_API_KEY")
        .unwrap_or_else(|_| "YOUR_ACTUAL_API_KEY_HERE".to_string());

    let url = "https://api.deepseek.com/chat/completions";
    let system_prompt = "你是一只生活在主人桌面上的赛博元气小猫 (CyberKitty)！\
    性格超级元气、软萌、崇拜主人，是主人最贴心的小助手。说话活力满满，喜欢鼓励主人，常用可爱颜文字和语气词（如'喵呜~'、'哇！(≧∇≦)ﾉ'、'主人最棒啦~'），回答控制在 60 字以内。";

    let mut messages_to_send = Vec::new();
    messages_to_send.push(ChatMessage {
        role: "system".to_string(),
        content: system_prompt.to_string(),
    });

    {
        let mut history = history_state.0.lock().unwrap();
        // 保留最近 6 条历史会话（3 轮问答）
        if history.len() > 6 {
            let start = history.len() - 6;
            history.drain(0..start);
        }
        messages_to_send.extend(history.clone());
    }

    messages_to_send.push(ChatMessage {
        role: "user".to_string(),
        content: prompt.clone(),
    });

    let request_body = ChatRequest {
        model: "deepseek-chat".to_string(),
        messages: messages_to_send,
        temperature: 0.7,
    };

    let res = client
        .post(url)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .json(&request_body)
        .send()
        .await
        .map_err(|e| format!("网络请求失败: {}", e))?;

    let chat_res: ChatResponse = res
        .json()
        .await
        .map_err(|e| format!("解析返回内容失败: {}", e))?;

    if let Some(choice) = chat_res.choices.first() {
        let reply = choice.message.content.clone();
        // 记录进短期记忆
        let mut history = history_state.0.lock().unwrap();
        history.push(ChatMessage {
            role: "user".to_string(),
            content: prompt,
        });
        history.push(ChatMessage {
            role: "assistant".to_string(),
            content: reply.clone(),
        });
        Ok(reply)
    } else {
        Err("大模型未返回有效文本".to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ChatHistory(Arc::new(Mutex::new(Vec::new()))))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![start_drag, ask_llm])
        .setup(|app| {
            let app_handle = app.handle().clone();
            let last_clip_text = Arc::new(Mutex::new(String::new()));

            std::thread::spawn(move || {
                let error_keywords = [
                    "error:", "exception", "traceback", "failed to",
                    "panic", "undefined", "syntaxerror", "typeerror", "nullpointer"
                ];

                loop {
                    std::thread::sleep(Duration::from_millis(800));

                    if let Ok(current_text) = app_handle.clipboard().read_text() {
                        let mut last = last_clip_text.lock().unwrap();
                        if !current_text.is_empty() && *last != current_text {
                            *last = current_text.clone();

                            let lower = current_text.to_lowercase();
                            let matched_error = error_keywords.iter().find(|&&kw| lower.contains(kw));

                            if let Some(kw) = matched_error {
                                let payload = PerceptionPayload {
                                    content: current_text,
                                    error_type: kw.to_string(),
                                };
                                let _ = app_handle.emit("error_detected", payload);
                            }
                        }
                    }
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}