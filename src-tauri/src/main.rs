// An cua so console tren Windows khi chay ban release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    nef_study_app_lib::run()
}
