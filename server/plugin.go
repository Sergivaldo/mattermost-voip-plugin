package main

import (
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const maxVoiceBodyBytes = 8 * 1024

type Plugin struct {
	plugin.MattermostPlugin
	limiter voicePostLimiter
}

// OnActivate removes the locks left without expiration by versions before 1.2.0.
func (p *Plugin) OnActivate() error {
	const keysPerPage = 1000
	var locks []string
	for page := 0; ; page++ {
		keys, appErr := p.API.KVList(page, keysPerPage)
		if appErr != nil {
			p.API.LogWarn("failed to list old voice file locks", "error", appErr.Error())
			return nil
		}
		for _, key := range keys {
			if strings.HasPrefix(key, voiceFileLockPrefix) {
				locks = append(locks, key)
			}
		}
		if len(keys) < keysPerPage {
			break
		}
	}
	for _, key := range locks {
		if appErr := p.API.KVDelete(key); appErr != nil {
			p.API.LogWarn("failed to remove an old voice file lock", "error", appErr.Error())
		}
	}
	return nil
}

type voiceHandler func(w http.ResponseWriter, r *http.Request, userID string)

func (p *Plugin) ServeHTTP(_ *plugin.Context, w http.ResponseWriter, r *http.Request) {
	routes := map[string]map[string]voiceHandler{
		"/voice-posts": {http.MethodPost: p.handleCreateVoicePost},
		"/voice-marks": {http.MethodGet: p.handleGetVoiceMarks, http.MethodPut: p.handleSaveVoiceMarks},
	}
	methods, found := routes[r.URL.Path]
	if !found {
		http.NotFound(w, r)
		return
	}
	handle, allowed := methods[r.Method]
	if !allowed {
		w.Header().Set("Allow", strings.Join(slices.Sorted(maps.Keys(methods)), ", "))
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	userID := r.Header.Get("Mattermost-User-Id")
	if userID == "" {
		http.Error(w, "authentication required", http.StatusUnauthorized)
		return
	}
	if !hasValidRequestOriginHeader(r) {
		http.Error(w, "CSRF check failed", http.StatusForbidden)
		return
	}
	handle(w, r, userID)
}

func (p *Plugin) handleCreateVoicePost(w http.ResponseWriter, r *http.Request, userID string) {
	var input createVoicePostRequest
	if err := decodeRequest(w, r, &input); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	post, created, reqErr := p.createVoicePost(userID, input)
	if reqErr != nil {
		http.Error(w, reqErr.message, reqErr.status)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	if created {
		w.WriteHeader(http.StatusCreated)
	}
	p.writeJSON(w, post)
}

func (p *Plugin) writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(value); err != nil {
		p.API.LogWarn("failed to encode response", "error", err.Error())
	}
}

// MessageWillBePosted applies the voice rules to every new post, since the Mattermost API
// also accepts voice posts and quotes without going through this plugin's endpoint.
func (p *Plugin) MessageWillBePosted(_ *plugin.Context, post *model.Post) (*model.Post, string) {
	// Posts synced from another server were already checked there and receive their files later.
	if post.GetRemoteID() != "" {
		return nil, ""
	}
	isVoicePost := post.Type == voicePostType
	if isVoicePost {
		if err := p.prepareVoicePost(post); err != nil {
			return nil, err.Error()
		}
	}
	// The quoted audio may have been deleted meanwhile, which is no reason to lose the reply.
	dropQuote := hasVoiceQuote(post) && !p.isValidVoiceQuote(post)
	if dropQuote {
		// Mattermost merges the returned props into the original ones, so they are blanked and not removed.
		voiceQuote{}.addTo(post)
	}
	if !isVoicePost && !dropQuote {
		return nil, ""
	}
	return post, ""
}

func (p *Plugin) prepareVoicePost(post *model.Post) error {
	if len(post.FileIds) != 1 {
		return errors.New("a voice post needs exactly one audio file")
	}
	audio, err := voiceAudioFromPost(post)
	if err != nil {
		return err
	}
	audio.FileID = post.FileIds[0]
	if err := audio.validate(); err != nil {
		return err
	}
	if _, reqErr := p.getVoiceFile(audio.FileID); reqErr != nil {
		return errors.New(reqErr.message)
	}
	if !p.limiter.allow(post.UserId, time.Now()) {
		return errors.New(tooManyVoicePosts)
	}
	post.AddProp(voiceFileIDProp, audio.FileID)
	return nil
}

// MessageWillBeUpdated keeps the audio of a voice post and the quote of a reply unchanged on edits.
func (p *Plugin) MessageWillBeUpdated(_ *plugin.Context, newPost, oldPost *model.Post) (*model.Post, string) {
	kept := voiceQuoteProps
	if oldPost.Type == voicePostType {
		if !slices.Equal(newPost.FileIds, oldPost.FileIds) {
			return nil, "the audio of a voice post cannot be changed"
		}
		kept = slices.Concat(voiceQuoteProps, voiceProps)
	}
	for _, name := range kept {
		if value := oldPost.GetProp(name); value != nil {
			newPost.AddProp(name, value)
		} else if newPost.GetProp(name) != nil {
			return nil, "voice data cannot be added to an existing post"
		}
	}
	return newPost, ""
}

func hasValidRequestOriginHeader(r *http.Request) bool {
	if strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Requested-With")), "XMLHttpRequest") {
		return true
	}
	auth := strings.ToLower(strings.TrimSpace(r.Header.Get("Authorization")))
	return strings.HasPrefix(auth, "bearer ")
}

func decodeRequest(w http.ResponseWriter, r *http.Request, input any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxVoiceBodyBytes)
	defer r.Body.Close()

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(input); err != nil {
		return err
	}
	var trailing interface{}
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return errors.New("unexpected trailing request body")
	}
	return nil
}
