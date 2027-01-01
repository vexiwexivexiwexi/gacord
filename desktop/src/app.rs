use crate::{native, system};
use desktop::{games, update, APP_NAME, APP_PROTOCOL, APP_URL, APP_VERSION};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    env, fs,
    io::Read,
    os::windows::process::CommandExt,
    process::Command,
    thread,
    time::{Duration, Instant},
};
use tao::{
    dpi::{LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop, EventLoopBuilder, EventLoopProxy},
    platform::windows::{IconExtWindows, WindowBuilderExtWindows, WindowExtWindows},
    window::{Icon, ResizeDirection, Theme, UserAttentionType, Window, WindowBuilder},
};
use tray_icon::{
    menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem},
    MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent,
};
use webview2_com::{
    Microsoft::Web::WebView2::Win32::{COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_STATE_ALLOW, COREWEBVIEW2_PERMISSION_STATE_DENY},
    PermissionRequestedEventHandler,
};
use wry::{cookie, NewWindowResponse, PageLoadEvent, Rect, WebContext, WebView, WebViewBuilder, WebViewExtWindows};

const STRIP_HEIGHT: f64 = 22.0;
const RETRY_SECONDS: u64 = 5;
const UPDATE_LIMIT: u64 = 200 * 1024 * 1024;
const REVEAL_AFTER: Duration = Duration::from_secs(20);
const DETACHED: u32 = 0x0000_0008;
const BACKGROUND: (u8, u8, u8, u8) = (40, 43, 48, 255);

enum UserEvent {
    Splash(String, Option<f64>),
    Start,
    Page(String),
    Loaded,
    Activity(Value),
    Open(String),
    Show,
    Tray(TrayIconEvent),
    Menu(MenuEvent),
    Quit,
}

type Proxy = EventLoopProxy<UserEvent>;

fn check_for_update(proxy: &Proxy) -> Result<bool, ()> {
    let agent = native::agent();
    let release = match agent.get(&format!("{APP_URL}/desktop/latest.json")).call() {
        Ok(response) => update::parse(&response.into_string().map_err(|_| ())?),
        Err(ureq::Error::Status(..)) => None,
        Err(_) => return Err(()),
    };
    let Some(release) = release.filter(|x| update::newer(&x.version, APP_VERSION)) else { return Ok(false) };
    let Ok(response) = agent.get(&format!("{APP_URL}/desktop/{}", release.file)).call() else { return Ok(false) };
    let total = response.header("content-length").and_then(|x| x.parse::<f64>().ok()).unwrap_or(0.0);
    let mut reader = response.into_reader().take(UPDATE_LIMIT);
    let mut bytes = Vec::new();
    let mut chunk = [0u8; 65536];
    loop {
        let size = reader.read(&mut chunk).map_err(|_| ())?;
        if size == 0 {
            break;
        }
        bytes.extend_from_slice(&chunk[..size]);
        let part = if total > 0.0 { bytes.len() as f64 / total } else { 0.0 };
        let _ = proxy.send_event(UserEvent::Splash("Downloading update 1 of 1…".into(), Some(part)));
    }
    if !update::verified(&bytes, &release.sha256) {
        return Ok(false);
    }
    let _ = proxy.send_event(UserEvent::Splash("Installing update 1 of 1…".into(), Some(1.0)));
    let file = env::temp_dir().join(format!("{APP_PROTOCOL}-{}-{}", release.version, release.file));
    let started = fs::write(&file, &bytes).is_ok() && Command::new(&file).arg("--update").creation_flags(DETACHED).spawn().is_ok();
    Ok(started)
}

fn prepare(proxy: Proxy) {
    thread::spawn(move || loop {
        let _ = proxy.send_event(UserEvent::Splash("Checking for updates…".into(), None));
        match check_for_update(&proxy) {
            Ok(true) => {
                let _ = proxy.send_event(UserEvent::Quit);
                return;
            }
            Ok(false) => {
                let _ = proxy.send_event(UserEvent::Splash("Starting…".into(), None));
                let _ = proxy.send_event(UserEvent::Start);
                return;
            }
            Err(()) => {
                for left in (1..=RETRY_SECONDS).rev() {
                    let _ = proxy.send_event(UserEvent::Splash(format!("Update failed — retrying in {left} sec…"), None));
                    thread::sleep(Duration::from_secs(1));
                }
            }
        }
    });
}

fn listen(mut pipe: native::Pipe, proxy: Proxy) {
    thread::spawn(move || loop {
        let Some(connection) = pipe.accept() else {
            thread::sleep(Duration::from_millis(500));
            continue;
        };
        let mut message = String::new();
        let _ = connection.take(2048).read_to_string(&mut message);
        let _ = proxy.send_event(match message.split_once(' ') {
            Some(("open", link)) => UserEvent::Open(link.to_string()),
            _ if message == "quit" => UserEvent::Quit,
            _ => UserEvent::Show,
        });
    });
}

fn own_page(url: &str) -> bool {
    url.strip_prefix(APP_URL).is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '?', '#']))
}

fn choose_year(page: &WebView, year: &str) {
    let host = APP_URL.split("://").nth(1).unwrap_or_default().split(['/', ':']).next().unwrap_or_default();
    let cookie = cookie::Cookie::build(("client_era", year)).domain(host).path("/").same_site(cookie::SameSite::Lax).max_age(cookie::time::Duration::days(365)).build();
    let _ = if year == update::CURRENT_YEAR { page.delete_cookie(&cookie) } else { page.set_cookie(&cookie) };
}

fn allow_own_site(view: &WebView) {
    let handler = PermissionRequestedEventHandler::create(Box::new(|_, request| {
        let Some(request) = request else { return Ok(()) };
        unsafe {
            let mut address = windows::core::PWSTR::null();
            request.Uri(&mut address)?;
            let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
            request.PermissionKind(&mut kind)?;
            let allowed = own_page(webview2_com::take_pwstr(address).trim_end_matches('/'));
            request.SetState(if allowed { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })?;
        }
        Ok(())
    }));
    let mut token = 0;
    let _ = unsafe { view.webview().add_PermissionRequested(&handler, &mut token) };
}

struct Splash {
    window: Window,
    view: WebView,
}

fn splash(target: &EventLoop<UserEvent>, context: &mut WebContext, proxy: Proxy, visible: bool) -> Option<Splash> {
    let window = WindowBuilder::new()
        .with_title(APP_NAME)
        .with_inner_size(LogicalSize::new(300.0, 350.0))
        .with_decorations(false)
        .with_resizable(false)
        .with_visible(false)
        .with_window_icon(app_icon())
        .build(target)
        .ok()?;
    center(&window);
    let html = include_str!("splash.html").replace("__ICON__", &base64(include_bytes!(concat!(env!("ICON_FOLDER"), "/icon.png"))));
    let view = WebViewBuilder::new_with_web_context(context)
        .with_background_color(BACKGROUND)
        .with_ipc_handler(move |request| {
            let _ = proxy.send_event(UserEvent::Page(format!("splash {}", request.body())));
        })
        .with_html(html)
        .build(&window)
        .ok()?;
    window.set_visible(visible);
    Some(Splash { window, view })
}

fn center(window: &Window) {
    if let Some(screen) = window.current_monitor().or_else(|| window.primary_monitor()) {
        let (area, size, start) = (screen.size(), window.outer_size(), screen.position());
        window.set_outer_position(PhysicalPosition::new(
            start.x + (area.width as i32 - size.width as i32) / 2,
            start.y + (area.height as i32 - size.height as i32) / 2,
        ));
    }
}

fn app_icon() -> Option<Icon> {
    Icon::from_resource(1, None).ok()
}

fn unread_icon() -> Option<Icon> {
    const SIZE: i32 = 16;
    let pixels = (0..SIZE * SIZE).flat_map(|at| {
        let (x, y) = (at % SIZE * 2 - SIZE + 1, at / SIZE * 2 - SIZE + 1);
        if x * x + y * y <= SIZE * SIZE - 30 {
            [218, 55, 60, 255]
        } else {
            [0; 4]
        }
    });
    Icon::from_rgba(pixels.collect(), SIZE as u32, SIZE as u32).ok()
}

fn base64(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut text = String::with_capacity(bytes.len() * 4 / 3 + 4);
    for chunk in bytes.chunks(3) {
        let value = chunk.iter().enumerate().fold(0u32, |sum, (at, byte)| sum | (*byte as u32) << (16 - at * 8));
        for at in 0..4 {
            text.push(if at <= chunk.len() { LETTERS[(value >> (18 - at * 6)) as usize & 63] as char } else { '=' });
        }
    }
    text
}

struct Main {
    window: Window,
    page: WebView,
    strip: WebView,
    has_strip: bool,
    unread: bool,
}

impl Main {
    fn create(target: &EventLoop<UserEvent>, context: &mut WebContext, settings: &system::Settings, proxy: &Proxy, year: Option<&str>) -> wry::Result<Self> {
        let size = LogicalSize::new(settings.number("width").unwrap_or(1280.0).max(940.0), settings.number("height").unwrap_or(720.0).max(500.0));
        let window = WindowBuilder::new()
            .with_title(APP_NAME)
            .with_inner_size(size)
            .with_min_inner_size(LogicalSize::new(940.0, 500.0))
            .with_decorations(false)
            .with_undecorated_shadow(true)
            .with_drag_and_drop(false)
            .with_theme(Some(Theme::Dark))
            .with_background_color(BACKGROUND)
            .with_visible(false)
            .with_window_icon(app_icon())
            .with_taskbar_icon(app_icon())
            .build(target)
            .map_err(|error| wry::Error::Io(std::io::Error::other(error)))?;
        match (settings.number("x"), settings.number("y")) {
            (Some(x), Some(y)) if on_screen(&window, x, y) => window.set_outer_position(PhysicalPosition::new(x as i32, y as i32)),
            _ => center(&window),
        }
        window.set_maximized(settings.flag("maximized", false));

        let script = include_str!("page.js").replace("__ORIGIN__", APP_URL).replace("__VERSION__", APP_VERSION);
        let (messages, loads) = (proxy.clone(), proxy.clone());
        let page = WebViewBuilder::new_with_web_context(context)
            .with_background_color(BACKGROUND)
            .with_autoplay(true)
            .with_clipboard(true)
            .with_hotkeys_zoom(true)
            .with_initialization_script(script)
            .with_ipc_handler(move |request| {
                if own_page(&request.uri().to_string()) {
                    let _ = messages.send_event(UserEvent::Page(request.into_body()));
                }
            })
            .with_navigation_handler(|url| {
                let stay = own_page(&url) || url == "about:blank";
                if !stay {
                    system::open_outside(&url);
                }
                stay
            })
            .with_new_window_req_handler(|url, _| {
                if url.is_empty() || url == "about:blank" {
                    return NewWindowResponse::Allow;
                }
                system::open_outside(&url);
                NewWindowResponse::Deny
            })
            .with_on_page_load_handler(move |event, url| {
                if matches!(event, PageLoadEvent::Finished) && own_page(&url) {
                    let _ = loads.send_event(UserEvent::Loaded);
                }
            })
            .with_url(if year.is_some() { "about:blank".to_string() } else { format!("{APP_URL}/app") })
            .build_as_child(&window)?;
        allow_own_site(&page);
        if let Some(year) = year {
            choose_year(&page, year);
            page.load_url(&format!("{APP_URL}/app"))?;
        }
        let messages = proxy.clone();
        let strip = WebViewBuilder::new_with_web_context(context)
            .with_background_color((32, 34, 37, 255))
            .with_visible(false)
            .with_ipc_handler(move |request| {
                let _ = messages.send_event(UserEvent::Page(request.into_body()));
            })
            .with_html(include_str!("strip.html").replace("__NAME__", APP_NAME))
            .build_as_child(&window)?;
        let main = Self { window, page, strip, has_strip: false, unread: false };
        main.arrange();
        Ok(main)
    }

    fn arrange(&self) {
        let size = self.window.inner_size().to_logical::<f64>(self.window.scale_factor());
        let top = if self.has_strip { STRIP_HEIGHT } else { 0.0 };
        let area = |y: f64, height: f64| Rect { position: LogicalPosition::new(0.0, y).into(), size: LogicalSize::new(size.width, height.max(0.0)).into() };
        let _ = self.page.set_bounds(area(top, size.height - top));
        let _ = self.strip.set_bounds(area(0.0, STRIP_HEIGHT));
        let _ = self.strip.set_visible(self.has_strip);
        let script = format!("document.documentElement.dataset.maximized=\"{}\"", self.window.is_maximized());
        let _ = self.page.evaluate_script(&script);
        let _ = self.strip.evaluate_script(&script);
    }

    fn show(&self) {
        self.window.set_visible(true);
        self.window.set_minimized(false);
        self.window.set_focus();
        let _ = self.page.focus();
    }

    fn open(&self, link: &str) {
        if let Some(path) = update::page_for(link, APP_PROTOCOL) {
            let _ = self.page.load_url(&format!("{APP_URL}{path}"));
        }
    }

    fn deliver(&self, activity: &Value) {
        let text = Value::String(activity.to_string());
        let _ = self.page.evaluate_script(&format!("window.InstanceDesktop&&window.InstanceDesktop.receive({text})"));
    }

    fn title(&mut self, title: &str) {
        self.window.set_title(if title.is_empty() { APP_NAME } else { title });
        let unread = title.starts_with('(');
        if unread != self.unread {
            self.unread = unread;
            self.window.set_overlay_icon(if unread { unread_icon() } else { None }.as_ref());
            if unread && !self.window.is_focused() {
                self.window.request_user_attention(Some(UserAttentionType::Informational));
            }
        }
    }

    fn remember(&self, settings: &mut system::Settings) {
        let maximized = self.window.is_maximized();
        settings.set("maximized", json!(maximized));
        if !maximized && !self.window.is_minimized() {
            let size = self.window.inner_size().to_logical::<f64>(self.window.scale_factor());
            settings.set("width", json!(size.width));
            settings.set("height", json!(size.height));
            if let Ok(position) = self.window.outer_position() {
                settings.set("x", json!(position.x));
                settings.set("y", json!(position.y));
            }
        }
        settings.save();
    }
}

fn on_screen(window: &Window, x: f64, y: f64) -> bool {
    window.available_monitors().any(|screen| {
        let (start, size): (PhysicalPosition<i32>, PhysicalSize<u32>) = (screen.position(), screen.size());
        x >= start.x as f64 - 50.0 && y >= start.y as f64 - 50.0 && x < start.x as f64 + size.width as f64 - 100.0 && y < start.y as f64 + size.height as f64 - 100.0
    })
}

fn direction(side: &str) -> Option<ResizeDirection> {
    Some(match side {
        "n" => ResizeDirection::North,
        "s" => ResizeDirection::South,
        "e" => ResizeDirection::East,
        "w" => ResizeDirection::West,
        "ne" => ResizeDirection::NorthEast,
        "nw" => ResizeDirection::NorthWest,
        "se" => ResizeDirection::SouthEast,
        "sw" => ResizeDirection::SouthWest,
        _ => return None,
    })
}

pub fn run() {
    let arguments: Vec<String> = env::args().skip(1).collect();
    let link = arguments.iter().find(|x| x.starts_with(&format!("{APP_PROTOCOL}://"))).cloned();
    let year = arguments.iter().find_map(|x| x.strip_prefix("--year=")).filter(|x| update::is_year(x)).map(str::to_string);
    let restarted = arguments.iter().any(|x| x == "--restarted");
    let claimed = (0..if restarted { 50 } else { 1 }).find_map(|turn| {
        if turn > 0 {
            thread::sleep(Duration::from_millis(100));
        }
        native::Pipe::claim(&system::control_pipe())
    });
    let Some(pipe) = claimed else {
        system::tell_running_copy(&link.map_or("show".to_string(), |x| format!("open {x}")));
        return;
    };
    let mut settings = system::Settings::load();
    let hidden = arguments.iter().any(|x| x == "--autostart") && settings.flag("start_minimized", false);

    let events = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = events.create_proxy();
    listen(pipe, proxy.clone());

    let mut context = WebContext::new(Some(system::data_folder()));
    let mut loading = splash(&events, &mut context, proxy.clone(), !hidden);
    let mut main = match Main::create(&events, &mut context, &settings, &proxy, year.as_deref()) {
        Ok(main) => main,
        Err(error) => return system::complain(&format!("{APP_NAME} needs Microsoft Edge WebView2 to run. Install {APP_NAME} again to add it.\n\n{error}")),
    };

    let open = MenuItem::new(format!("Open {APP_NAME}"), true, None);
    let startup = CheckMenuItem::new("Open on Startup", true, system::starts_with_windows(), None);
    let minimized = CheckMenuItem::new("Start Minimized", true, settings.flag("start_minimized", false), None);
    let to_tray = CheckMenuItem::new("Close Button Minimizes to Tray", true, settings.flag("minimize_to_tray", true), None);
    let updates = MenuItem::new("Check for Updates…", true, None);
    let quit = MenuItem::new(format!("Quit {APP_NAME}"), true, None);
    let menu = Menu::new();
    let _ = menu.append_items(&[&open, &PredefinedMenuItem::separator(), &startup, &minimized, &to_tray, &PredefinedMenuItem::separator(), &updates, &quit]);
    let (clicks, choices) = (proxy.clone(), proxy.clone());
    TrayIconEvent::set_event_handler(Some(move |event| {
        let _ = clicks.send_event(UserEvent::Tray(event));
    }));
    MenuEvent::set_event_handler(Some(move |event| {
        let _ = choices.send_event(UserEvent::Menu(event));
    }));
    let mut tray = TrayIconBuilder::new().with_tooltip(APP_NAME).with_menu(Box::new(menu)).with_menu_on_left_click(false);
    if let Ok(icon) = tray_icon::Icon::from_resource(1, None) {
        tray = tray.with_icon(icon);
    }
    let tray = tray.build().ok();

    let (found, apps, invites) = (proxy.clone(), proxy.clone(), proxy.clone());
    native::watch_games(move |activity| {
        let _ = found.send_event(UserEvent::Activity(activity));
    });
    native::serve_games(
        move |activity| {
            let _ = apps.send_event(UserEvent::Activity(activity));
        },
        move |code| {
            let _ = invites.send_event(UserEvent::Open(format!("{APP_PROTOCOL}://-/invite/{code}")));
        },
    );
    prepare(proxy.clone());

    let mut activities: BTreeMap<String, Value> = BTreeMap::new();
    let mut wants_games = false;
    let mut waiting = link;
    let (mut started, mut loaded, mut revealed) = (false, false, false);
    let mut deadline: Option<Instant> = None;

    events.run(move |event, _, flow| {
        let _keep = (&context, &tray);
        *flow = deadline.map_or(ControlFlow::Wait, ControlFlow::WaitUntil);
        match event {
            Event::UserEvent(UserEvent::Splash(text, part)) => {
                if let Some(splash) = &loading {
                    let _ = splash.view.evaluate_script(&format!("window.show&&window.show({},{})", json!(text), json!(part)));
                }
            }
            Event::UserEvent(UserEvent::Start) => {
                started = true;
                deadline = Some(Instant::now() + REVEAL_AFTER);
                if let Some(link) = waiting.take() {
                    main.open(&link);
                }
            }
            Event::UserEvent(UserEvent::Loaded) => {
                loaded = true;
                main.arrange();
            }
            Event::UserEvent(UserEvent::Activity(activity)) => {
                let id = activity["socketId"].as_str().unwrap_or_default().to_string();
                if activity["activity"].is_null() {
                    activities.remove(&id);
                } else {
                    activities.insert(id.clone(), activity.clone());
                }
                if wants_games {
                    if id != games::DETECTED {
                        main.deliver(&activity);
                    }
                    main.deliver(&games::detected(&activities));
                }
            }
            Event::UserEvent(UserEvent::Open(link)) => {
                main.open(&link);
                if revealed {
                    main.show();
                }
            }
            Event::UserEvent(UserEvent::Show) => {
                if revealed {
                    main.show();
                } else if let Some(splash) = &loading {
                    splash.window.set_visible(true);
                    splash.window.set_focus();
                }
            }
            Event::UserEvent(UserEvent::Tray(TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. })) => {
                let _ = proxy.send_event(UserEvent::Show);
            }
            Event::UserEvent(UserEvent::Tray(_)) => {}
            Event::UserEvent(UserEvent::Menu(choice)) => {
                if choice.id == *open.id() {
                    let _ = proxy.send_event(UserEvent::Show);
                } else if choice.id == *startup.id() {
                    system::set_starts_with_windows(startup.is_checked());
                    startup.set_checked(system::starts_with_windows());
                } else if choice.id == *minimized.id() {
                    settings.set("start_minimized", json!(minimized.is_checked()));
                    settings.save();
                } else if choice.id == *to_tray.id() {
                    settings.set("minimize_to_tray", json!(to_tray.is_checked()));
                    settings.save();
                } else if choice.id == *updates.id() {
                    main.remember(&mut settings);
                    if let Ok(program) = env::current_exe() {
                        let _ = Command::new(program).arg("--restarted").creation_flags(DETACHED).spawn();
                    }
                    std::process::exit(0);
                } else if choice.id == *quit.id() {
                    let _ = proxy.send_event(UserEvent::Quit);
                }
            }
            Event::UserEvent(UserEvent::Quit) => {
                if revealed {
                    main.remember(&mut settings);
                }
                *flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserEvent::Page(text)) => {
                if text.starts_with("splash ") {
                    if let Some(splash) = &loading {
                        let _ = splash.window.drag_window();
                    }
                    return;
                }
                let Ok(message) = serde_json::from_str::<Value>(&text) else { return };
                match message["kind"].as_str().unwrap_or_default() {
                    "drag" => drop(main.window.drag_window()),
                    "resize" => {
                        if let Some(side) = message["value"].as_str().and_then(direction) {
                            let _ = main.window.drag_resize_window(side);
                        }
                    }
                    "minimize" => main.window.set_minimized(true),
                    "maximize" => main.window.set_maximized(!main.window.is_maximized()),
                    "close" => {
                        main.remember(&mut settings);
                        if settings.flag("minimize_to_tray", true) {
                            main.window.set_visible(false);
                        } else {
                            *flow = ControlFlow::Exit;
                        }
                    }
                    "bar" => {
                        main.has_strip = message["value"] == "strip";
                        main.arrange();
                    }
                    "title" => main.title(message["value"].as_str().unwrap_or_default()),
                    "games" => {
                        wants_games = message["value"] == true;
                        if wants_games {
                            activities.values().filter(|x| x["socketId"] != games::DETECTED).for_each(|x| main.deliver(x));
                            main.deliver(&games::detected(&activities));
                        }
                    }
                    _ => {}
                }
            }
            Event::WindowEvent { window_id, event, .. } if window_id == main.window.id() => match event {
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => main.arrange(),
                WindowEvent::CloseRequested => {
                    let _ = proxy.send_event(UserEvent::Page(r#"{"kind":"close"}"#.into()));
                }
                WindowEvent::Focused(true) => {
                    main.window.request_user_attention(None);
                    let _ = main.page.focus();
                }
                _ => {}
            },
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => *flow = ControlFlow::Exit,
            _ => {}
        }
        if started && !revealed && (loaded || deadline.is_some_and(|x| Instant::now() >= x)) {
            revealed = true;
            deadline = None;
            let wanted = loading.take().is_none_or(|splash| splash.window.is_visible());
            if wanted {
                main.show();
            }
        }
    });
}
