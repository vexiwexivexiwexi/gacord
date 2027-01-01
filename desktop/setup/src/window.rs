use std::sync::{
    atomic::{AtomicBool, AtomicUsize, Ordering},
    mpsc::Receiver,
    OnceLock,
};
use windows::{
    core::{w, HSTRING, PCWSTR},
    Win32::{
        Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM},
        Graphics::Gdi::*,
        System::LibraryLoader::GetModuleHandleW,
        UI::{
            HiDpi::{GetDpiForSystem, SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2},
            WindowsAndMessaging::*,
        },
    },
};

static FRAME: AtomicUsize = AtomicUsize::new(0);
static STEP: AtomicUsize = AtomicUsize::new(0);
static LOGOS: OnceLock<Vec<(i32, isize)>> = OnceLock::new();
static YEARS: OnceLock<Vec<String>> = OnceLock::new();
static CHOSEN: AtomicUsize = AtomicUsize::new(0);
static DONE: AtomicBool = AtomicBool::new(false);
const STEPS: usize = 4;
const COLUMNS: usize = 3;
pub const MOST_YEARS: usize = 12;
const BEAT: usize = 60;
const BACKGROUND: COLORREF = COLORREF(0x0030_2b28);
const TEXT: COLORREF = COLORREF(0x00ff_ffff);
const TRACK: COLORREF = COLORREF(0x0045_403d);
const FILL: COLORREF = COLORREF(0x008d_7f73);
const QUIET: COLORREF = COLORREF(0x00c1_bab5);
const ACCENT: COLORREF = COLORREF(0x00f2_6558);
const BUTTON: Area = Area { x: 22, y: 292, width: 256, height: 38 };

#[derive(Clone, Copy)]
struct Area {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

impl Area {
    fn has(&self, x: i32, y: i32) -> bool {
        (self.x..self.x + self.width).contains(&x) && (self.y..self.y + self.height).contains(&y)
    }
}

fn year_area(at: usize) -> Area {
    Area { x: 22 + (at % COLUMNS) as i32 * 88, y: 92 + (at / COLUMNS) as i32 * 46, width: 80, height: 38 }
}

pub fn step(done: usize) {
    STEP.store(done, Ordering::Relaxed);
}

fn logos(scale: &impl Fn(i32) -> i32) -> Vec<(i32, isize)> {
    let Ok(module) = (unsafe { GetModuleHandleW(None) }) else { return Vec::new() };
    (scale(92)..=scale(104))
        .filter_map(|size| {
            let icon = unsafe { LoadImageW(Some(module.into()), PCWSTR(1 as _), IMAGE_ICON, size, size, LR_DEFAULTCOLOR) }.ok()?;
            Some((size, icon.0 as isize))
        })
        .collect()
}

unsafe fn write(canvas: HDC, text: &str, area: RECT, height: i32, weight: i32, color: COLORREF) {
    let font = CreateFontW(-height, 0, 0, 0, weight, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, 0, w!("Segoe UI"));
    let old = SelectObject(canvas, font.into());
    SetBkMode(canvas, TRANSPARENT);
    SetTextColor(canvas, color);
    let (mut line, mut words) = (area, text.encode_utf16().collect::<Vec<u16>>());
    DrawTextW(canvas, &mut words, &mut line, DT_CENTER | DT_SINGLELINE | DT_VCENTER);
    SelectObject(canvas, old);
    let _ = DeleteObject(font.into());
}

unsafe fn block(canvas: HDC, area: RECT, corner: i32, color: COLORREF) {
    let (brush, pen) = (CreateSolidBrush(color), CreatePen(PS_SOLID, 1, color));
    let (old_brush, old_pen) = (SelectObject(canvas, brush.into()), SelectObject(canvas, pen.into()));
    let _ = RoundRect(canvas, area.left, area.top, area.right, area.bottom, corner, corner);
    SelectObject(canvas, old_brush);
    SelectObject(canvas, old_pen);
    let _ = DeleteObject(brush.into());
    let _ = DeleteObject(pen.into());
}

unsafe fn paint_progress(canvas: HDC, width: i32, scale: impl Fn(i32) -> i32) {
    let logos = LOGOS.get_or_init(|| logos(&scale));
    let turn = (FRAME.load(Ordering::Relaxed) % BEAT) as f64 / BEAT as f64 * std::f64::consts::TAU;
    let grown = (1.0 - turn.cos()) / 2.0 * logos.len().saturating_sub(1) as f64;
    if let Some((size, icon)) = logos.get(grown.round() as usize) {
        let _ = DrawIconEx(canvas, scale(150) - size / 2, scale(151) - size / 2, HICON(*icon as _), *size, *size, 0, None, DI_NORMAL);
    }
    write(canvas, "Installing…", RECT { left: 0, top: scale(220), right: width, bottom: scale(242) }, scale(16), 500, TEXT);
    let bar = |length: i32, color| block(canvas, RECT { left: scale(60), top: scale(251), right: scale(60) + length, bottom: scale(259) }, scale(8), color);
    bar(scale(180), TRACK);
    let done = STEP.load(Ordering::Relaxed).min(STEPS) as i32;
    if done > 0 {
        bar(scale(180) * done / STEPS as i32, FILL);
    }
}

unsafe fn paint_years(canvas: HDC, years: &[String], width: i32, scale: impl Fn(i32) -> i32) {
    let area = |x: Area| RECT { left: scale(x.x), top: scale(x.y), right: scale(x.x + x.width), bottom: scale(x.y + x.height) };
    write(canvas, "Choose your year", RECT { left: 0, top: scale(20), right: width, bottom: scale(48) }, scale(20), 600, TEXT);
    write(canvas, "You can change it later in Settings.", RECT { left: 0, top: scale(50), right: width, bottom: scale(72) }, scale(13), 400, QUIET);
    for (at, year) in years.iter().enumerate() {
        let chosen = at == CHOSEN.load(Ordering::Relaxed);
        block(canvas, area(year_area(at)), scale(8), if chosen { ACCENT } else { TRACK });
        write(canvas, if at == 0 { "Latest" } else { year }, area(year_area(at)), scale(15), 500, if chosen { TEXT } else { QUIET });
    }
    block(canvas, area(BUTTON), scale(8), ACCENT);
    write(canvas, "Continue", area(BUTTON), scale(15), 500, TEXT);
}

fn paint(window: HWND) {
    unsafe {
        let mut area = RECT::default();
        let _ = GetClientRect(window, &mut area);
        let scale = |x: i32| x * area.right / 300;
        let mut paint = PAINTSTRUCT::default();
        let screen = BeginPaint(window, &mut paint);
        let canvas = CreateCompatibleDC(Some(screen));
        let bitmap = CreateCompatibleBitmap(screen, area.right, area.bottom);
        let before = SelectObject(canvas, bitmap.into());
        let background = CreateSolidBrush(BACKGROUND);
        FillRect(canvas, &area, background);
        let _ = DeleteObject(background.into());

        match YEARS.get() {
            Some(years) => paint_years(canvas, years, area.right, scale),
            None => paint_progress(canvas, area.right, scale),
        }
        let _ = BitBlt(screen, 0, 0, area.right, area.bottom, Some(canvas), 0, 0, SRCCOPY);
        SelectObject(canvas, before);
        let _ = DeleteObject(bitmap.into());
        let _ = DeleteDC(canvas);
        let _ = EndPaint(window, &paint);
    }
}

fn place(window: HWND, x: i32, y: i32) -> (i32, i32) {
    let mut area = RECT::default();
    let _ = unsafe { GetClientRect(window, &mut area) };
    let size = area.right.max(1);
    (x * 300 / size, y * 300 / size)
}

fn clickable(x: i32, y: i32) -> bool {
    YEARS.get().is_some_and(|years| BUTTON.has(x, y) || (0..years.len()).any(|at| year_area(at).has(x, y)))
}

fn click(x: i32, y: i32) {
    let Some(years) = YEARS.get() else { return };
    if BUTTON.has(x, y) {
        DONE.store(true, Ordering::Relaxed);
    } else if let Some(at) = (0..years.len()).find(|at| year_area(*at).has(x, y)) {
        CHOSEN.store(at, Ordering::Relaxed);
    }
}

fn press(key: u16) {
    let Some(years) = YEARS.get() else { return };
    let at = CHOSEN.load(Ordering::Relaxed);
    let next = match key {
        0x0D | 0x20 => return DONE.store(true, Ordering::Relaxed),
        0x25 => at.saturating_sub(1),
        0x26 => at.checked_sub(COLUMNS).unwrap_or(at),
        0x27 => at + 1,
        0x28 => at + COLUMNS,
        _ => return,
    };
    if next < years.len() {
        CHOSEN.store(next, Ordering::Relaxed);
    }
}

fn point(at: LPARAM) -> (i32, i32) {
    (at.0 as i16 as i32, (at.0 >> 16) as i16 as i32)
}

unsafe extern "system" fn handle(window: HWND, message: u32, first: WPARAM, second: LPARAM) -> LRESULT {
    match message {
        WM_PAINT => paint(window),
        WM_ERASEBKGND => return LRESULT(1),
        WM_NCHITTEST => {
            let (x, y) = point(second);
            let mut at = POINT { x, y };
            let _ = ScreenToClient(window, &mut at);
            let (x, y) = place(window, at.x, at.y);
            return LRESULT(if clickable(x, y) { HTCLIENT } else { HTCAPTION } as isize);
        }
        WM_LBUTTONUP => {
            let (x, y) = point(second);
            let (x, y) = place(window, x, y);
            click(x, y);
        }
        WM_KEYDOWN => press(first.0 as u16),
        WM_CLOSE => DONE.store(YEARS.get().is_some(), Ordering::Relaxed),
        _ => return DefWindowProcW(window, message, first, second),
    }
    LRESULT(0)
}

pub fn show_until<T>(name: &str, done: &Receiver<T>, offered: impl Fn(&T) -> Vec<String>) -> Option<(T, Option<usize>)> {
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let module = GetModuleHandleW(None).ok()?;
        let class = WNDCLASSW { lpfnWndProc: Some(handle), hInstance: module.into(), lpszClassName: w!("InstanceSetup"), hCursor: LoadCursorW(None, IDC_ARROW).ok()?, ..Default::default() };
        RegisterClassW(&class);
        let scaled = |x: i32| x * GetDpiForSystem() as i32 / 96;
        let (width, height) = (scaled(300), scaled(350));
        let (x, y) = ((GetSystemMetrics(SM_CXSCREEN) - width) / 2, (GetSystemMetrics(SM_CYSCREEN) - height) / 2);
        let title = HSTRING::from(name);
        let window = CreateWindowExW(WS_EX_APPWINDOW, w!("InstanceSetup"), &title, WS_POPUP | WS_VISIBLE, x, y, width, height, None, None, Some(module.into()), None).ok()?;
        let mut finished = None;
        loop {
            let mut message = MSG::default();
            while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                let _ = TranslateMessage(&message);
                DispatchMessageW(&message);
            }
            if DONE.load(Ordering::Relaxed) {
                let _ = DestroyWindow(window);
                return finished.map(|value| (value, Some(CHOSEN.load(Ordering::Relaxed))));
            }
            if finished.is_some() {
                std::thread::sleep(std::time::Duration::from_millis(33));
            } else if let Ok(value) = done.recv_timeout(std::time::Duration::from_millis(33)) {
                let years = offered(&value);
                if years.len() < 2 {
                    let _ = DestroyWindow(window);
                    return Some((value, None));
                }
                let _ = YEARS.set(years);
                let _ = SetForegroundWindow(window);
                finished = Some(value);
            }
            FRAME.fetch_add(1, Ordering::Relaxed);
            let _ = InvalidateRect(Some(window), None, false);
        }
    }
}

pub fn complain(name: &str, text: &str) {
    unsafe { MessageBoxW(None, &HSTRING::from(text), &HSTRING::from(name), MB_OK | MB_ICONERROR) };
}
