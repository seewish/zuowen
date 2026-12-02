/* 共享 API Key 管理
   规则：默认仅存内存（刷新即清）；勾选「记住 Key」后存 localStorage，全站共享 */

var ArkKey = (function () {
  var MEM = '__ark_mem__';
  var LS = 'ocean_ark_key';

  function readLocal() {
    try { return localStorage.getItem(LS) || ''; } catch (e) { return ''; }
  }
  function writeLocal(v) {
    try {
      if (v) localStorage.setItem(LS, v);
      else localStorage.removeItem(LS);
    } catch (e) {}
  }
  function readMem() {
    try { return sessionStorage.getItem(MEM) || ''; } catch (e) { return ''; }
  }
  function writeMem(v) {
    try {
      if (v) sessionStorage.setItem(MEM, v);
      else sessionStorage.removeItem(MEM);
    } catch (e) {}
  }

  return {
    ENDPOINT: 'https://ark.cn-beijing.volces.com/api/v3/responses',
    MODEL: 'doubao-seed-2-1-pro-260915',

    /* 取得当前 key：优先 localStorage（已勾选记住），退回内存 */
    get: function () {
      return readLocal() || readMem();
    },
    /* 是否处于「记住」状态 */
    remembered: function () {
      return !!readLocal();
    },
    /* 设置 key。remember=true 则持久化 */
    set: function (key, remember) {
      var v = (key || '').trim();
      writeMem(v);
      if (remember) writeLocal(v);
      else if (!v) writeLocal('');
      return v;
    },
    clear: function () {
      writeMem('');
      writeLocal('');
    },
    /* 挂载一个输入框 + 记住勾选框，返回校验结果 */
    mount: function (inputEl, rememberEl, onChange) {
      var cur = this.get();
      if (inputEl) {
        inputEl.value = cur;
        inputEl.addEventListener('input', function () {
          ArkKey.set(this.value, rememberEl && rememberEl.checked);
          if (onChange) onChange(this.value);
        });
      }
      if (rememberEl) {
        rememberEl.checked = this.remembered();
        rememberEl.addEventListener('change', function () {
          ArkKey.set(inputEl ? inputEl.value : '', this.checked);
          if (onChange) onChange(inputEl ? inputEl.value : '');
        });
      }
      return cur;
    }
  };
})();

if (typeof module !== 'undefined') module.exports = ArkKey;
