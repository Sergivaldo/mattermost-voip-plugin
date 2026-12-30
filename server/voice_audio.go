package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/mattermost/mattermost/server/public/model"
)

const (
	voicePostType     = "custom_voice_message"
	voiceFileIDProp   = "voice_file_id"
	voiceDurationProp = "voice_duration"
	voiceWaveformProp = "voice_waveform"

	voiceWaveformBars = 48
	// The recorder stops at 5 minutes; the extra minute covers browsers that delay its timer.
	maxVoiceDurationSeconds = 6 * 60
	maxVoiceFileBytes       = 10 * 1024 * 1024
)

var voiceProps = []string{voiceFileIDProp, voiceDurationProp, voiceWaveformProp}

// voiceAudio is the audio of a voice post, as stored in the post props.
type voiceAudio struct {
	FileID   string  `json:"voice_file_id"`
	Duration float64 `json:"voice_duration"`
	Waveform []int   `json:"voice_waveform"`
}

func voiceAudioFromPost(post *model.Post) (voiceAudio, error) {
	var audio voiceAudio
	data, err := json.Marshal(post.GetProps())
	if err == nil {
		err = json.Unmarshal(data, &audio)
	}
	if err != nil {
		return audio, errInvalidVoiceMetadata
	}
	return audio, nil
}

var errInvalidVoiceMetadata = errors.New("invalid audio metadata")

func (a voiceAudio) validate() error {
	if a.FileID == "" {
		return errors.New("a voice post needs exactly one audio file")
	}
	if a.Duration < 0 || a.Duration > maxVoiceDurationSeconds {
		return errInvalidVoiceMetadata
	}
	if len(a.Waveform) != 0 && len(a.Waveform) != voiceWaveformBars {
		return errInvalidVoiceMetadata
	}
	for _, value := range a.Waveform {
		if value < 0 || value > 255 {
			return errInvalidVoiceMetadata
		}
	}
	return nil
}

func (a voiceAudio) props() model.StringInterface {
	props := model.StringInterface{voiceFileIDProp: a.FileID}
	if a.Duration > 0 {
		props[voiceDurationProp] = a.Duration
	}
	if len(a.Waveform) != 0 {
		props[voiceWaveformProp] = a.Waveform
	}
	return props
}

func (p *Plugin) getVoiceFile(fileID string) (*model.FileInfo, *requestError) {
	fileInfo, appErr := p.API.GetFileInfo(fileID)
	if appErr != nil || fileInfo == nil || fileInfo.DeleteAt != 0 {
		return nil, &requestError{http.StatusBadRequest, "audio file not found"}
	}
	if !isSupportedVoiceFile(fileInfo) {
		return nil, &requestError{http.StatusBadRequest, "uploaded file is not audio"}
	}
	if fileInfo.Size > maxVoiceFileBytes {
		return nil, &requestError{http.StatusRequestEntityTooLarge, "audio file is too large"}
	}
	return fileInfo, nil
}

func isSupportedVoiceFile(fileInfo *model.FileInfo) bool {
	mimeType := strings.ToLower(strings.TrimSpace(fileInfo.MimeType))
	if strings.HasPrefix(mimeType, "audio/") {
		return true
	}
	// Mattermost may identify an audio-only WebM upload as video/webm because
	// WebM is a container format that can hold either audio or video.
	return mimeType == "video/webm" && strings.EqualFold(fileInfo.Extension, "webm")
}
