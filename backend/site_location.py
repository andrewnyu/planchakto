"""User-controlled location references, separate from the frozen geometry/checker contracts."""
from typing import Literal
from pydantic import Field
from .domain import Model
from .planning_models import Strategy


class PlaceLocation(Model):
    source:Literal['google_places']='google_places'
    # Persist only the exempt identifier; resolve provider content live in the browser.
    place_id:str=Field(min_length=1,max_length=300,pattern=r'^\S+$')


class PinLocation(Model):
    source:Literal['user']='user'
    latitude:float=Field(ge=-90,le=90,allow_inf_nan=False)
    longitude:float=Field(ge=-180,le=180,allow_inf_nan=False)
    basis:str=Field(default='User-selected project location; not a survey or roof measurement',min_length=1,max_length=500)


class SiteStrategy(Strategy):
    location:PlaceLocation|PinLocation|None=Field(default=None,discriminator='source')
