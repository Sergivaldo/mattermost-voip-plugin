package main

import (
	"encoding/json"
	"errors"

	"github.com/mattermost/mattermost/server/public/model"
)

const (
	voiceQuotePostIDProp  = "voice_quote_post_id"
	voiceQuoteSecondsProp = "voice_quote_seconds"
)

var voiceQuoteProps = []string{voiceQuotePostIDProp, voiceQuoteSecondsProp}

// voiceQuote points to a moment of a voice post that a reply refers to, as stored in the reply props.
type voiceQuote struct {
	PostID  string  `json:"voice_quote_post_id"`
	Seconds float64 `json:"voice_quote_seconds"`
}

func voiceQuoteFromPost(post *model.Post) (voiceQuote, error) {
	var quote voiceQuote
	data, err := json.Marshal(post.GetProps())
	if err == nil {
		err = json.Unmarshal(data, &quote)
	}
	return quote, err
}

func (q voiceQuote) validate() error {
	if !model.IsValidId(q.PostID) || q.Seconds < 0 || q.Seconds > maxVoiceDurationSeconds {
		return errors.New("invalid voice quote")
	}
	return nil
}

func (q voiceQuote) addTo(post *model.Post) {
	post.AddProp(voiceQuotePostIDProp, q.PostID)
	post.AddProp(voiceQuoteSecondsProp, q.Seconds)
}

func hasVoiceQuote(post *model.Post) bool {
	quote, err := voiceQuoteFromPost(post)
	return err != nil || quote != (voiceQuote{})
}

// isValidVoiceQuote tells whether the reply quotes an existing moment of a voice post in its own thread.
func (p *Plugin) isValidVoiceQuote(reply *model.Post) bool {
	quote, err := voiceQuoteFromPost(reply)
	if err != nil || quote.validate() != nil || reply.RootId == "" {
		return false
	}
	quoted, appErr := p.API.GetPost(quote.PostID)
	if appErr != nil || quoted == nil || quoted.Type != voicePostType || quoted.ChannelId != reply.ChannelId {
		return false
	}
	if quoted.Id != reply.RootId && quoted.RootId != reply.RootId {
		return false
	}
	audio, err := voiceAudioFromPost(quoted)
	// Posts without a stored duration are quoted as they are.
	return err == nil && (audio.Duration == 0 || quote.Seconds <= audio.Duration)
}
