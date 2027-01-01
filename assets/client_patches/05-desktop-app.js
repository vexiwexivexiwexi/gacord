(() => {
    if (!window.InstanceDesktop) return;
    const properties = { os: "Windows", browser: "Discord Client", device: "", device_model_name: "", system_locale: navigator.language, has_client_mods: false };
    localStorage.setItem("deviceProperties", JSON.stringify(properties));
    localStorage.setItem("devicePropertiesVersion", "1");
})();
