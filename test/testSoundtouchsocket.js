const assert = require('node:assert/strict');
const SoundTouchSocket = require('../soundtouchsocket');

describe('SoundTouchSocket now-playing artwork', () => {
    function handleNowPlaying(data) {
        const socket = Object.create(SoundTouchSocket.prototype);
        let result;
        socket.adapter = { log: { debug: () => {} } };
        socket.emit = (event, value) => {
            assert.equal(event, 'nowPlaying');
            result = value;
        };
        socket._handleNowPlaying(data);
        return result;
    }

    it('uses ContentItem.containerArt when the art element is absent', () => {
        const result = handleNowPlaying({
            $: { source: 'RADIO_BROWSER' },
            ContentItem: { containerArt: 'https://example.com/station.png' },
        });

        assert.equal(result.art, 'https://example.com/station.png');
        assert.equal(result.contentItem.containerArt, 'https://example.com/station.png');
    });

    it('prefers the now-playing art element when both artwork values exist', () => {
        const result = handleNowPlaying({
            $: { source: 'RADIO_BROWSER' },
            art: { _: 'https://example.com/current-art.png' },
            ContentItem: { containerArt: 'https://example.com/station.png' },
        });

        assert.equal(result.art, 'https://example.com/current-art.png');
    });

    it('keeps artwork empty when neither source provides it', () => {
        const result = handleNowPlaying({
            $: { source: 'RADIO_BROWSER' },
        });

        assert.equal(result.art, '');
        assert.equal(result.contentItem, null);
    });
});
