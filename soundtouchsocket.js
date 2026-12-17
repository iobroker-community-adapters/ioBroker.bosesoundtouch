/* jshint -W097 */
// jshint strict:false
/* jslint node: true */
/* jslint esversion: 6 */

'use strict';

const format = require('string-format');

module.exports = class soundtouchsocket extends require('node:events').EventEmitter {
    /**
     *
     */
    constructor(adapter) {
        super();
        this.address = adapter.config.address;
        if (!this.address) {
            throw new Error('soundtouchsocket needs an address');
        }
        this.adapter = adapter;
        this.request = require('request');
        this.promise = require('es6-promise');
        this.xml2js = require('xml2js');
        this.js2xml = new this.xml2js.Builder({
            headless: true,
            rootName: 'ContentItem',
            renderOpts: { pretty: false },
        });
    }

    /**
     *
     */
    connect() {
        this.adapter.log.debug('connect');
        const instance = this;

        return new this.promise.Promise(function (resolve, reject) {
            const address = `ws://${instance.address}:8080/`;
            const WebSocket = require('ws');

            instance.adapter.log.info(`connecting to host ${address}`);
            instance.ws = new WebSocket(address, 'gabbo');

            instance.ws.on('open', function () {
                instance._onOpen(resolve);
            });
            instance.ws.on('close', function () {
                instance._onClose();
            });
            instance.ws.on('error', function (error) {
                instance._onError(error, reject);
            });
            instance.ws.on('message', function (data, flags) {
                instance._onMessage(data, flags);
            });
        });
    }

    /**
     *
     */
    _heartBeatFunc() {
        this.adapter.log.debug('_heartBeatFunc');
        if (Date.now() - this._lastMessage > 30000) {
            this.adapter.log.warn('heartbeat timeout');
            this.ws.close();
            clearInterval(this.heartBeatInterval);
        } else {
            //this.adapter.log.debug('<span style="color:darkblue;">sending heartbeat');
            this.send('webserver/pingRequest');
        }
    }

    /**
     *
     */
    _restartHeartBeat() {
        this.adapter.log.debug('_restartHeartBeat');
        this._lastMessage = Date.now();
        clearInterval(this.heartBeatInterval);
        const instance = this;
        this.heartBeatInterval = setInterval(function () {
            instance._heartBeatFunc();
        }, 10000);
    }

    /**
     *
     */
    _onOpen(resolve) {
        this.adapter.log.debug('onOpen');
        this._restartHeartBeat();
        this.emit('connected');
        resolve();
    }

    /**
     *
     */
    _onClose() {
        this.adapter.log.debug('onClose');
        clearInterval(this.heartBeatInterval);
        this.emit('closed');
    }

    /**
     *
     */
    _onError(error, reject) {
        this.adapter.log.error(`websocket error ${error}`);
        this.emit('error', error);
        reject();
    }

    /**
     *
     */
    _onMessage(data /*, flags*/) {
        this.adapter.log.debug('onMessage');
        this._parse(data);
    }

    /**
     *
     */
    send(data) {
        const instance = this;
        return new this.promise.Promise(function (resolve, reject) {
            instance.adapter.log.debug(`Send: ${data}`);
            instance.ws.send(data, function ackSend(err) {
                if (err) {
                    reject(err);
                } else {
                    resolve();
                }
            });
        });
    }

    /**
     *
     */
    _handleVolume(volume) {
        this.adapter.log.debug(`received [volume]:${volume.actualvolume}`);
        const obj = {
            volume: volume.actualvolume,
            muted: volume.muteenabled == 'true',
        };
        this.emit('volume', obj);
    }

    /**
     *
     */
    _handlePresets(data) {
        const object = [];
        for (let i = 0; i < 6; i++) {
            object[i] = {
                source: '',
                name: '',
                iconUrl: '',
            };
        }
        if (data.presets) {
            this.adapter.log.debug(`received [presets]:${JSON.stringify(data.presets)}`);
            if (data.presets.preset) {
                const presets = data.presets.preset;
                let contentItem;
                let id;
                if (Array.isArray(presets)) {
                    for (const i in presets) {
                        contentItem = presets[i].ContentItem;
                        id = presets[i].$.id - 1;
                        object[id].source = contentItem.$.source;
                        object[id].name = contentItem.itemName;
                        object[id].iconUrl = contentItem.containerArt;
                    }
                } else {
                    contentItem = presets.ContentItem;
                    id = presets.$.id - 1;
                    object[id].source = contentItem.$.source;
                    object[id].name = contentItem.itemName;
                    object[id].iconUrl = contentItem.containerArt;
                }
            }
        }
        this.emit('presets', object);
    }

    /**
     *
     */
    _handleSources(data) {
        this.adapter.log.debug(`received [sources]:${JSON.stringify(data.sourceItem)}`);
        const object = [];
        for (const i in data.sourceItem) {
            const source = data.sourceItem[i].$;
            object.push({
                name: source.source,
                sourceAccount: source.sourceAccount,
                isLocal: source.isLocal == 'true',
                multiRoomAllowed: source.multiroomallowed,
                status: source.status,
            });
        }
        this.emit('sources', object);
    }

    /**
     *
     */
    _handleDeviceInfo(data) {
        this.adapter.log.debug(`received [info] ${JSON.stringify(data)}`);
        let networkInfo;
        if (Array.isArray(data.networkInfo)) {
            networkInfo = data.networkInfo[0];
        } else {
            networkInfo = data.networkInfo;
        }
        const object = {
            name: data.name,
            type: data.type,
            macAddress: data.$.deviceID,
            ipAddress: networkInfo.ipAddress,
        };
        this.emit('deviceInfo', object);
    }

    /**
     *
     */
    _handleNowPlaying(data) {
        this.adapter.log.debug(`received [now_playing] ${JSON.stringify(data)}`);
        const object = {
            source: data.$.source,
            track: '',
            artist: '',
            album: '',
            station: '',
            art: '',
            genre: '',
            time: '',
            total: '',
            playStatus: '',
            repeatStatus: '',
            shuffleStatus: '',
            contentItem: null,
        };
        switch (data.$.source) {
            case 'AMAZON':
            case 'BLUETOOTH':
            case 'INTERNET_RADIO':
            case 'SPOTIFY':
            case 'DEEZER':
            case 'STORED_MUSIC':
            case 'TUNEIN':
            case 'RADIO_BROWSER':
                object.track = data.track;
                object.artist = data.artist;
                object.album = data.album;
                object.station = data.stationName;
                if (data.art && data.art._) {
                    object.art = data.art._;
                } else if (data.ContentItem && data.ContentItem.containerArt) {
                    // AfterTouch keeps station artwork on the played ContentItem.
                    // xml2js uses explicitArray: false, so containerArt is a string.
                    object.art = data.ContentItem.containerArt;
                }
                if (data.genre) {
                    object.genre = data.genre;
                }
                if (data.ContentItem) {
                    object.contentItem = data.ContentItem;
                }
                if (data.time && data.time._) {
                    object.time = data.time._;
                }
                if (data.time && data.time.$ && data.time.$.total) {
                    object.total = data.time.$.total;
                }
                object.playStatus = data.playStatus;
                if (data.repeatSetting) {
                    object.repeatSetting = data.repeatSetting;
                }
                if (data.shuffleSetting) {
                    object.shuffleSetting = data.shuffleSetting;
                }
                break;

            case 'PRODUCT':
                object.station = data.$.sourceAccount;
                break;
        }

        this.emit('nowPlaying', object);
    }

    /**
     *
     */
    _handleZone(data) {
        this.emit('zones', data);
    }

    /**
     *
     */
    _onJsData(jsData) {
        this.adapter.log.debug(JSON.stringify(jsData));
        for (const infoItem in jsData) {
            switch (infoItem) {
                case 'info':
                    this._handleDeviceInfo(jsData[infoItem]);
                    break;

                case 'nowPlaying':
                    this._handleNowPlaying(jsData[infoItem]);
                    break;

                case 'bass':
                    this._handleBassInfo(jsData[infoItem]);
                    break;

                case 'bassCapabilities':
                    this._handleBassCaps(jsData[infoItem]);
                    break;

                case 'volume': {
                    const volume = jsData.volume;
                    if (volume) {
                        this._handleVolume(volume);
                    }
                    break;
                }

                case 'presets':
                    this._handlePresets(jsData);
                    break;

                case 'sources':
                    this._handleSources(jsData[infoItem]);
                    break;

                case 'zone':
                    this._handleZone(jsData[infoItem]);
                    break;

                case 'trackInfo':
                    this._handleTrackInfo(jsData[infoItem]);
                    break;

                case 'updates':
                    if (Object.prototype.hasOwnProperty.call(jsData, 'updates')) {
                        for (const updateItem in jsData.updates) {
                            switch (updateItem) {
                                case 'nowPlayingUpdated': {
                                    const nowPlaying = jsData.updates.nowPlayingUpdated.nowPlaying;
                                    if (nowPlaying) {
                                        this._handleNowPlaying(nowPlaying);
                                    } else {
                                        this.getInfo();
                                    }
                                    break;
                                }

                                case 'volumeUpdated': {
                                    const vol = jsData.updates.volumeUpdated.volume;
                                    if (vol) {
                                        this._handleVolume(vol);
                                    } else {
                                        this.getVolume();
                                    }
                                    break;
                                }

                                case 'zoneUpdated': {
                                    this._handleZone(jsData.updates.zoneUpdated.zone);
                                    break;
                                }
                            }
                        }
                    }
                    break;
            }
        }

        this._restartHeartBeat();
    }

    /**
     *
     */
    _parse(xml) {
        const instance = this;
        this.xml2js.parseString(xml, { explicitArray: false }, function (err, jsData) {
            if (err) {
                instance.adapter.log.error(err);
            } else {
                instance._onJsData(jsData);
            }
        });
    }

    /**
     *
     */
    _postCallback(error /*, response, body*/) {
        if (error) {
            this.adapter.log.error(error, 'error');
        }
        /*else {
            this.adapter.log.debug('_post: ' + body);//options.baseUrl + command + ' - ' + bodyString);
        }*/
    }

    /**
     *
     */
    _post(command, bodyString) {
        const options = {
            baseUrl: `http://${this.address}:8090/`,
            uri: command,
            body: bodyString,
        };
        this.adapter.log.debug(`_post: ${options.baseUrl}${command} - ${bodyString}`);
        this.request.post(options, (error, response, body) => this._postCallback(error, response, body));
    }

    /**
     *
     */
    setValue(command, args, value) {
        if (args !== '' && args[0] != ' ') {
            args = ` ${args}`;
        }
        const bodyString = `<${command}${args}>${value}</${command}>`;
        this._post(command, bodyString);
    }

    /**
     *
     */
    createZone(master, slaves) {
        const body = '<zone master="{}"> {} </zone>';
        const member = '<member ipaddress="{}">{}</member>';

        let members = '';
        slaves.forEach(slave => {
            members = members + format(member, slave.ip, slave.mac);
        });
        const str = format(body, master.mac, members);
        this._post('setZone', str);
    }

    /**
     *
     */
    addZoneSlave(master, slave, socket) {
        const body = '<zone master="{}"> {} </zone>';
        const member = `<member ipaddress="${slave.ip}">${slave.mac}</member>`;
        const str = format(body, master.mac, member);
        socket._post('addZoneSlave', str);
    }

    /**
     *
     */
    removeZoneSlave(master, slave, socket) {
        const body = '<zone master="{}"> {} </zone>';
        const member = `<member ipaddress="${slave.ip}">${slave.mac}</member>`;
        const str = format(body, master.mac, member);
        socket._post('removeZoneSlave', str);
    }

    /**
     *
     */
    playSource(source, sourceAccount, contentItem) {
        let str;
        if (contentItem) {
            str = this.js2xml.buildObject(contentItem);
        } else {
            const body = '<ContentItem source="{}" sourceAccount="{}"></ContentItem>';
            str = format(body, source, sourceAccount);
        }
        this._post('select', str);
    }

    /**
     * Play a live stream URL via SOAP AVTransport calls (SetAVTransportURI + Play)
     * @param {string} url stream url
     * @param {string} title optional title for metadata
     */
    playStream(url, title) {
        const instance = this;
        const baseUrl = `http://${this.address}:8091/`;

        const setBody = `<?xml version="1.0"?>\n<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"\n        s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">\n        <s:Body>\n            <u:SetAVTransportURI xmlns:u="urn:schemas-upnp-org:service:AVTransport:1">\n                <InstanceID>0</InstanceID>\n                <CurrentURI>${url}</CurrentURI>\n                <CurrentURIMetaData>&lt;DIDL-Lite xmlns=&quot;urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/&quot; xmlns:dc=&quot;http://purl.org/dc/elements/1.1/&quot; xmlns:upnp=&quot;urn:schemas-upnp-org:metadata-1-0/upnp/&quot;&gt;&lt;item id=&quot;0&quot; parentID=&quot;-1&quot; restricted=&quot;1&quot;&gt;&lt;dc:title&gt;${title || ''}&lt;/dc:title&gt;&lt;upnp:class&gt;object.item.audioItem.audioBroadcast&lt;/upnp:class&gt;&lt;res protocolInfo=&quot;http-get:*:audio/mpeg:*&quot;&gt;${url}&lt;/res&gt;&lt;/item&gt;&lt;/DIDL-Lite&gt;</CurrentURIMetaData>\n                </u:SetAVTransportURI>\n            </s:Body>\n</s:Envelope>`;

        const playBody = `<?xml version="1.0"?>\n<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"\n        s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">\n        <s:Body>\n            <u:Play xmlns:u="urn:schemas-upnp-org:service:AVTransport:1">\n               <InstanceID>0</InstanceID>\n               <Speed>1</Speed>\n            </u:Play>\n            </s:Body>\n</s:Envelope>`;

        const options1 = {
            baseUrl: baseUrl,
            uri: 'AVTransport/Control',
            headers: {
                'Content-Type': 'text/xml; charset="utf-8"',
                SOAPACTION: '"urn:schemas-upnp-org:service:AVTransport:1#SetAVTransportURI"',
            },
            body: setBody,
        };

        const options2 = {
            baseUrl: baseUrl,
            uri: 'AVTransport/Control',
            headers: {
                'Content-Type': 'text/xml; charset="utf-8"',
                SOAPACTION: '"urn:schemas-upnp-org:service:AVTransport:1#Play"',
            },
            body: playBody,
        };

        this.adapter.log.debug(`playStream: ${url}`);
        this.request.post(options1, (error, response, body) => this._postCallback(error /*, response, body*/));
        // small delay could be required on some devices, but immediate call works for most
        this.request.post(options2, (error, response, body) => this._postCallback(error /*, response, body*/));
    }

    /**
     *
     */
    get(value) {
        const instance = this;
        const command = `http://${this.address}:8090/${value}`;
        this.adapter.log.debug(`request: ${command}`);
        this.request.get(command, function (error, response, body) {
            if (error) {
                instance.adapter.log.error(response.statusCode);
            } else {
                instance._parse(body);
            }
        });
    }

    /**
     *
     */
    getDeviceInfo() {
        this.get('info');
    }

    /**
     *
     */
    getPlayInfo() {
        this.get('now_playing');
    }

    /**
     *
     */
    getPresets() {
        this.get('presets');
    }

    /**
     *
     */
    getVolume() {
        this.get('volume');
    }

    /**
     *
     */
    getSources() {
        this.get('sources');
    }

    /**
     *
     */
    getZone() {
        this.get('getZone');
    }

    /**
     *
     */
    updateAll() {
        this.adapter.log.debug('updateAll');
        const instance = this;
        return this.promise.Promise.all([
            instance.getDeviceInfo(),
            instance.getPlayInfo(),
            instance.getPresets(),
            //_instance.getBassCapabilities(),
            //_instance.getBassInfo(),
            instance.getVolume(),
            instance.getSources(),
            instance.getZone(),
            //_instance.getTrackInfo()
        ]);
    }
};
