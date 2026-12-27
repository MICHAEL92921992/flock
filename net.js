/* net.js — room pub/sub over MQTT-over-WSS.
   No accounts, no server of ours. Two public brokers are used at once: a room
   works as long as either one is up, and every message goes out on both, so both
   players always meet. Messages carry a sequence number so the duplicate that
   arrives on the second broker is dropped. */
(function (global) {
  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];

  function Net() {
    this.clients = []; this.code = ''; this.topic = ''; this.ready = false; this.readyCount = 0;
    this.onmsg = null; this.onstatus = null; this.queue = []; this.seen = {}; this.seenN = 0;
    this.seq = 0; this.selfId = Math.random().toString(36).slice(2, 10); this.lastError = '';
  }

  Net.prototype.connect = function (code, cb) {
    this.code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    this.topic = 'flockv1/' + this.code;
    this.onstatus = cb;
    var self = this;
    this._t0 = performance.now();
    BROKERS.forEach(function (url) {
      var c = mqtt.connect(url, {
        clientId: 'flock_' + self.selfId + '_' + Math.random().toString(36).slice(2, 6),
        keepalive: 25, clean: true, reconnectPeriod: 1500, connectTimeout: 8000, protocolVersion: 4
      });
      self.clients.push(c);
      c.on('connect', function () {
        c.subscribe(self.topic, { qos: 0 }, function (err) {
          if (err) { self.lastError = err.message; return; }
          self.readyCount++;
          if (!self.ready) {
            self.ready = true;
            console.log('[net] ready in ' + Math.round(performance.now() - (self._t0 || performance.now())) + 'ms on ' + url);
            self.onstatus && self.onstatus('ready');
            while (self.queue.length) self._pub(self.queue.shift());
          }
        });
      });
      c.on('message', function (t, payload) {
        if (!self.onmsg) return;
        var m;
        try { m = JSON.parse(payload.toString()); } catch (e) { return; }
        if (!m || m.from === self.selfId) return;
        if (m.n) {
          var k = m.from + ':' + m.n;
          if (self.seen[k]) return;
          self.seen[k] = 1;
          if (++self.seenN > 600) { self.seen = {}; self.seenN = 0; }
        }
        self.onmsg(m);
      });
      c.on('error', function (e) {
        self.lastError = (e && e.message) || 'error';
        if (!self.ready) self.onstatus && self.onstatus('error');
      });
      c.on('close', function () {
        if (self.readyCount > 0) self.readyCount--;
        if (self.readyCount <= 0 && self.ready) { self.ready = false; self.onstatus && self.onstatus('reconnecting'); }
      });
    });
  };

  Net.prototype._pub = function (s) {
    for (var i = 0; i < this.clients.length; i++) {
      var c = this.clients[i];
      if (c.connected) { try { c.publish(this.topic, s, { qos: 0 }); } catch (e) {} }
    }
  };

  Net.prototype.send = function (obj) {
    if (!this.clients.length) return;
    obj.from = this.selfId;
    obj.n = ++this.seq;
    var s = JSON.stringify(obj);
    if (this.ready) this._pub(s);
    else { this.queue.push(s); if (this.queue.length > 40) this.queue.shift(); }
  };

  Net.prototype.close = function () {
    for (var i = 0; i < this.clients.length; i++) { try { this.clients[i].end(true); } catch (e) {} }
    this.clients = []; this.ready = false; this.readyCount = 0; this.queue = []; this.seen = {};
  };

  global.Net = Net;
})(window);
